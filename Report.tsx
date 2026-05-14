import { useCallback, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Upload, FileSpreadsheet, Play, Copy, Download, CheckCircle2, X, Sparkles, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useClassifyCases, useGenerateReport } from "@workspace/api-client-react";
import { parseExcelFile, ExcelParseError, type RawCaseRow } from "@/lib/excelParse";
import { buildDemoCases } from "@/lib/demoCases";
import { format, subDays } from "date-fns";

function nowLocal(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
function dayAgoLocal(): string {
  const d = subDays(new Date(), 1);
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function DropZone({ label, file, onFile, testId }: {
  label: string; file: File | null; onFile: (f: File | null) => void; testId: string;
}) {
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div
      className={`group relative rounded-xl border-2 border-dashed p-6 text-center transition-all cursor-pointer ${
        over ? "border-primary bg-primary/5" : "border-border bg-muted/20 hover:border-primary/50"
      }`}
      data-testid={testId}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault(); setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      onClick={() => inputRef.current?.click()}
    >
      <input
        ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
      {file ? (
        <div className="flex items-center justify-center gap-3">
          <FileSpreadsheet className="w-8 h-8 text-emerald-500" />
          <div className="text-left">
            <div className="text-sm font-medium truncate max-w-[240px]">{file.name}</div>
            <div className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB · 已就绪</div>
          </div>
          <button
            className="ml-2 p-1 rounded-md hover:bg-destructive/20 text-destructive"
            onClick={(e) => { e.stopPropagation(); onFile(null); }}
            data-testid={`${testId}-remove`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <Upload className="w-8 h-8 mx-auto text-muted-foreground group-hover:text-primary transition-colors" />
          <div className="text-sm font-medium">{label}</div>
          <div className="text-xs text-muted-foreground">点击或拖拽 .xlsx / .xls 文件</div>
        </div>
      )}
    </div>
  );
}

export default function ReportPage() {
  const [fraudFile, setFraudFile] = useState<File | null>(null);
  const [theftFile, setTheftFile] = useState<File | null>(null);
  const [startTime, setStartTime] = useState<string>(dayAgoLocal());
  const [endTime, setEndTime] = useState<string>(nowLocal());
  const [report, setReport] = useState<string>("");
  const [stats, setStats] = useState<{
    total: number; fraud: number; theft: number;
    highRisk?: number; needsReview?: number; disagreement?: number;
    excluded?: number; unrecognized?: number;
    cases?: Array<Record<string, unknown>>;
  } | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);

  const classify = useClassifyCases();
  const generate = useGenerateReport();
  const busy = classify.isPending || generate.isPending;

  const runOnRows = useCallback(async (allRows: RawCaseRow[], errors: string[]) => {
    setImportErrors(errors);
    const startMs = new Date(startTime).getTime();
    const endMs = new Date(endTime).getTime();
    const filtered = allRows.filter((r) => {
      if (!r.caseTime) return true;
      const t = new Date(r.caseTime).getTime();
      return t >= startMs && t <= endMs;
    });

    if (filtered.length === 0) {
      toast.warning("时间范围内未找到任何案件");
      return;
    }

    const batchId = `batch-${format(new Date(), "yyyyMMdd-HHmmss")}`;
    const startISO = new Date(startTime).toISOString();
    const endISO = new Date(endTime).toISOString();

    toast.info(`已解析 ${filtered.length} 起案件，正在分类...`);
    const cls = await classify.mutateAsync({
      data: { batchId, startTime: startISO, endTime: endISO, cases: filtered },
    });
    setStats({
      total: cls.totalProcessed,
      fraud: cls.fraudCount,
      theft: cls.theftCount,
      highRisk: cls.highRiskCount ?? 0,
      needsReview: cls.needsReviewCount ?? 0,
      disagreement: cls.disagreementCount ?? 0,
      excluded: cls.excludedCount ?? 0,
      unrecognized: cls.unrecognizedCount ?? 0,
      cases: (cls.cases ?? []) as unknown as Array<Record<string, unknown>>,
    });

    toast.info("正在生成日报...");
    const rep = await generate.mutateAsync({
      data: { batchId, startTime: startISO, endTime: endISO },
    });
    setReport(rep.reportText ?? "");
    toast.success("日报生成完成");
  }, [startTime, endTime, classify, generate]);

  const handleRun = useCallback(async () => {
    if (!fraudFile && !theftFile) {
      toast.error("请至少上传一份案件表");
      return;
    }
    const allRows: RawCaseRow[] = [];
    const errors: string[] = [];
    toast.info("正在解析 Excel 文件...");
    for (const [file, cat] of [[fraudFile, "fraud"], [theftFile, "theft"]] as const) {
      if (!file) continue;
      try {
        const rows = await parseExcelFile(file, cat);
        if (rows.length === 0) {
          errors.push(`${file.name}: 已识别表头但无有效数据行`);
        }
        allRows.push(...rows);
      } catch (e) {
        const msg = e instanceof ExcelParseError ? e.reasonZh : (e instanceof Error ? e.message : String(e));
        errors.push(`${file.name}: ${msg}`);
        toast.error(msg);
      }
    }
    if (allRows.length === 0) {
      setImportErrors(errors);
      if (errors.length > 0) toast.error("Excel 解析失败，请查看错误明细");
      return;
    }
    try {
      await runOnRows(allRows, errors);
    } catch (e) {
      toast.error("处理失败：" + (e instanceof Error ? e.message : String(e)));
    }
  }, [fraudFile, theftFile, runOnRows]);

  const handleLoadDemo = useCallback(async () => {
    try {
      toast.info("正在导入演示数据...");
      // 自动放宽时间窗口到最近 48 小时，确保演示数据全部命中。
      const end = new Date(); end.setSeconds(0, 0);
      const start = new Date(end.getTime() - 48 * 3600 * 1000);
      const startStr = new Date(start.getTime() - start.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const endStr = new Date(end.getTime() - end.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      setStartTime(startStr); setEndTime(endStr);
      const rows = buildDemoCases();
      // 直接基于 demo rows 调一遍分类 + 日报，不走时间过滤（演示数据时间已在 48h 内）
      const batchId = `demo-${format(new Date(), "yyyyMMdd-HHmmss")}`;
      const startISO = start.toISOString();
      const endISO = end.toISOString();
      const cls = await classify.mutateAsync({
        data: { batchId, startTime: startISO, endTime: endISO, cases: rows },
      });
      setStats({
        total: cls.totalProcessed,
        fraud: cls.fraudCount,
        theft: cls.theftCount,
        highRisk: cls.highRiskCount ?? 0,
        needsReview: cls.needsReviewCount ?? 0,
        disagreement: cls.disagreementCount ?? 0,
        excluded: cls.excludedCount ?? 0,
        unrecognized: cls.unrecognizedCount ?? 0,
        cases: (cls.cases ?? []) as unknown as Array<Record<string, unknown>>,
      });
      const rep = await generate.mutateAsync({
        data: { batchId, startTime: startISO, endTime: endISO },
      });
      setReport(rep.reportText ?? "");
      setImportErrors([]);
      toast.success(`演示数据已导入：${cls.totalProcessed} 起案件`);
    } catch (e) {
      toast.error("演示数据导入失败：" + (e instanceof Error ? e.message : String(e)));
    }
  }, [classify, generate]);

  const handleDownloadErrors = useCallback(() => {
    if (importErrors.length === 0) return;
    const text = importErrors.join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `导入错误明细_${format(new Date(), "yyyyMMdd_HHmm")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }, [importErrors]);

  const handleCopy = useCallback(async () => {
    if (!report) return;
    await navigator.clipboard.writeText(report);
    toast.success("已复制到剪贴板");
  }, [report]);

  const handleDownload = useCallback(() => {
    if (!report) return;
    const blob = new Blob([report], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `刑管日报_${format(new Date(), "yyyyMMdd_HHmm")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }, [report]);

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto" data-testid="page-report">
      <Card className="p-6 bg-card border-card-border">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight">数据导入与研判</h2>
            <p className="text-xs text-muted-foreground mt-1">上传诈骗、盗窃案件 Excel，按时间窗口启动智能研判</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <DropZone label="上传诈骗案件表" file={fraudFile} onFile={setFraudFile} testId="dropzone-fraud" />
          <DropZone label="上传盗窃案件表" file={theftFile} onFile={setTheftFile} testId="dropzone-theft" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
          <div>
            <Label className="text-xs tracking-wider uppercase text-muted-foreground">起始时间</Label>
            <Input type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="mt-1" data-testid="input-start" />
          </div>
          <div>
            <Label className="text-xs tracking-wider uppercase text-muted-foreground">结束时间</Label>
            <Input type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="mt-1" data-testid="input-end" />
          </div>
          <div className="flex items-end gap-2">
            <Button onClick={handleRun} disabled={busy} className="flex-1 bg-primary hover:bg-primary/90 ring-glow" data-testid="btn-run">
              {busy ? "处理中..." : <><Play className="w-4 h-4 mr-2" />启动研判</>}
            </Button>
            <Button
              onClick={handleLoadDemo}
              disabled={busy}
              variant="outline"
              className="border-primary/40 text-primary hover:bg-primary/10"
              data-testid="btn-demo"
              title="无需上传 Excel，一键载入 8 起典型演示案例（含冒充公检法/刷单/虚假投资/盗窃/弱信号/帮信排除）"
            >
              <Sparkles className="w-4 h-4 mr-1.5" />演示数据
            </Button>
          </div>
        </div>
      </Card>

      {importErrors.length > 0 && (
        <Card className="p-4 bg-card border-rose-500/40" data-testid="card-import-errors">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-rose-400">
              <AlertTriangle className="w-4 h-4" />
              <span className="text-sm font-semibold">导入异常 {importErrors.length} 项</span>
            </div>
            <Button size="sm" variant="outline" onClick={handleDownloadErrors} data-testid="btn-download-errors">
              <Download className="w-3.5 h-3.5 mr-1.5" />下载错误明细
            </Button>
          </div>
          <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside max-h-40 overflow-y-auto">
            {importErrors.map((e, i) => <li key={i} className="break-all">{e}</li>)}
          </ul>
        </Card>
      )}

      {stats && (
        <>
          <Card className="p-4 bg-card border-card-border" data-testid="card-import-summary">
            <div className="text-xs tracking-wider uppercase text-muted-foreground mb-2">导入结果摘要</div>
            <div className="grid grid-cols-3 md:grid-cols-6 gap-3 text-sm">
              <div><div className="text-muted-foreground text-xs">总条数</div><div className="text-base font-semibold tabular-nums">{(stats.total ?? 0) + (stats.excluded ?? 0)}</div></div>
              <div><div className="text-muted-foreground text-xs">成功入库</div><div className="text-base font-semibold tabular-nums text-emerald-400">{stats.total}</div></div>
              <div><div className="text-muted-foreground text-xs">排除帮信</div><div className="text-base font-semibold tabular-nums text-muted-foreground">{stats.excluded ?? 0}</div></div>
              <div><div className="text-muted-foreground text-xs">无法识别</div><div className="text-base font-semibold tabular-nums text-amber-400">{stats.unrecognized ?? 0}</div></div>
              <div><div className="text-muted-foreground text-xs">高风险</div><div className="text-base font-semibold tabular-nums text-rose-400">{stats.highRisk ?? 0}</div></div>
              <div><div className="text-muted-foreground text-xs">需复核</div><div className="text-base font-semibold tabular-nums text-orange-400">{stats.needsReview ?? 0}</div></div>
            </div>
          </Card>

          <div className="grid grid-cols-3 md:grid-cols-6 gap-4">
            <Card className="p-4 bg-card border-card-border">
              <div className="text-xs tracking-wider uppercase text-muted-foreground">已处理</div>
              <div className="text-2xl font-bold mt-1 tabular-nums" data-testid="stat-total">{stats.total}</div>
            </Card>
            <Card className="p-4 bg-card border-card-border">
              <div className="text-xs tracking-wider uppercase text-muted-foreground">诈骗</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-primary">{stats.fraud}</div>
            </Card>
            <Card className="p-4 bg-card border-card-border">
              <div className="text-xs tracking-wider uppercase text-muted-foreground">盗窃</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-emerald-500">{stats.theft}</div>
            </Card>
            <Card className="p-4 bg-card border-card-border">
              <div className="text-xs tracking-wider uppercase text-muted-foreground">高风险</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-rose-400" data-testid="stat-high-risk">{stats.highRisk ?? 0}</div>
            </Card>
            <Card className="p-4 bg-card border-card-border">
              <div className="text-xs tracking-wider uppercase text-muted-foreground">待人工复核</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-orange-400" data-testid="stat-needs-review">{stats.needsReview ?? 0}</div>
            </Card>
            <Card className="p-4 bg-card border-card-border">
              <div className="text-xs tracking-wider uppercase text-muted-foreground">裁判不一致</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-amber-400" data-testid="stat-disagreement">{stats.disagreement ?? 0}</div>
            </Card>
          </div>

          {Array.isArray(stats.cases) && stats.cases.length > 0 && (
            <Card className="p-5 bg-card border-card-border" data-testid="card-classify-results">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold tracking-tight">研判结果（前 20 条）</h3>
                <span className="text-xs text-muted-foreground">最终分类 · 风险等级 · 置信度 · 三方一致性</span>
              </div>
              <div className="space-y-1.5 text-sm">
                {stats.cases.slice(0, 20).map((c, i) => {
                  const risk = (c.riskLevel as string | null) ?? null;
                  const riskColor = risk === "high" ? "text-rose-400 border-rose-500/50 bg-rose-500/10"
                    : risk === "medium" ? "text-amber-400 border-amber-500/50 bg-amber-500/10"
                    : risk === "low" ? "text-sky-400 border-sky-500/50 bg-sky-500/10"
                    : "text-muted-foreground border-border";
                  const agree = (c.agreementStatus as string | null);
                  const agreeLabel = agree === "all_agree" ? "三方一致" : agree === "majority_2of3" ? "多数同意" : agree === "all_split" ? "三方分歧" : "—";
                  const conf = c.confidence as number | null;
                  return (
                    <div key={i} className="grid grid-cols-12 gap-2 items-center px-3 py-2 rounded-md bg-muted/20">
                      <div className="col-span-1 text-xs text-muted-foreground">{c.district as string ?? "—"}</div>
                      <div className="col-span-3 truncate">{(c.fraudTypeName as string) ?? (c.theftTypeId as string) ?? (c.cause as string) ?? "—"}</div>
                      <div className="col-span-2">
                        <span className={`text-[11px] px-2 py-0.5 rounded border ${riskColor}`}>{risk === "high" ? "高风险" : risk === "medium" ? "中风险" : risk === "low" ? "低风险" : "—"}</span>
                      </div>
                      <div className="col-span-2 text-xs text-muted-foreground">{agreeLabel}</div>
                      <div className="col-span-2 text-xs text-muted-foreground tabular-nums">{conf != null ? `置信 ${(conf * 100).toFixed(0)}%` : "—"}</div>
                      <div className="col-span-2 text-right">
                        {c.needsHumanReview ? <span className="text-[11px] px-2 py-0.5 rounded border border-orange-500/50 text-orange-400 bg-orange-500/10">待复核</span> : <span className="text-xs text-muted-foreground">—</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </>
      )}

      {report && (
        <Card className="bg-card border-card-border overflow-hidden" data-testid="report-output">
          <div className="px-5 py-3 border-b border-border flex items-center justify-between bg-muted/20">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              <h3 className="text-sm font-semibold tracking-tight">研判日报</h3>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={handleCopy} data-testid="btn-copy">
                <Copy className="w-3.5 h-3.5 mr-1.5" />一键复制
              </Button>
              <Button size="sm" variant="outline" onClick={handleDownload} data-testid="btn-download">
                <Download className="w-3.5 h-3.5 mr-1.5" />导出 TXT
              </Button>
            </div>
          </div>
          <pre className="p-6 text-sm leading-relaxed whitespace-pre-wrap font-sans tabular-nums max-h-[600px] overflow-y-auto">
            {report}
          </pre>
        </Card>
      )}
    </div>
  );
}
