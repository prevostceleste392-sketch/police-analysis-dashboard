import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  useListFraudTypes,
  useListKeywordRules,
  useCreateKeywordRule,
  useUpdateKeywordRule,
  useDeleteKeywordRule,
  useListTheftTypes,
  getListKeywordRulesQueryKey,
  getListTheftTypesQueryKey,
  useUpdateTheftType,
} from "@workspace/api-client-react";
import { Plus, Trash2, Pencil } from "lucide-react";
import { toast } from "sonner";

function RuleEditor({ fraudTypeId, onClose, initial }: {
  fraudTypeId: string; onClose: () => void; initial?: { id: number; pattern: string; weight: number; isRegex: boolean };
}) {
  const qc = useQueryClient();
  const create = useCreateKeywordRule();
  const update = useUpdateKeywordRule();
  const [pattern, setPattern] = useState(initial?.pattern ?? "");
  const [weight, setWeight] = useState<number>(initial?.weight ?? 8);
  const [isRegex, setIsRegex] = useState(initial?.isRegex ?? false);

  async function save() {
    if (!pattern.trim()) { toast.error("请填写关键词"); return; }
    try {
      if (initial) {
        await update.mutateAsync({ id: initial.id, data: { pattern, weight, isRegex } });
      } else {
        await create.mutateAsync({ data: { fraudTypeId, pattern, weight, isRegex } });
      }
      qc.invalidateQueries({ queryKey: getListKeywordRulesQueryKey({ fraudTypeId }) });
      toast.success("已保存");
      onClose();
    } catch (e) {
      toast.error("保存失败");
    }
  }

  return (
    <DialogContent data-testid="dialog-rule">
      <DialogHeader>
        <DialogTitle>{initial ? "编辑规则" : "新增规则"}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4">
        <div>
          <Label>关键词 / 正则模式</Label>
          <Input value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="例如：刷单 或 兼职+(赚钱|被骗)" data-testid="input-pattern" />
          <div className="text-xs text-muted-foreground mt-1">使用 A+B 表示同时包含 A 和 B；勾选下方启用正则。</div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>权重</Label>
            <Input type="number" value={weight} onChange={(e) => setWeight(Number(e.target.value))} data-testid="input-weight" />
          </div>
          <div className="flex items-end gap-3">
            <div className="flex items-center gap-2">
              <Switch checked={isRegex} onCheckedChange={setIsRegex} data-testid="switch-regex" />
              <span className="text-sm">启用正则</span>
            </div>
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>取消</Button>
        <Button onClick={save} data-testid="btn-save-rule">保存</Button>
      </DialogFooter>
    </DialogContent>
  );
}

function FraudTypePanel() {
  const { data: types } = useListFraudTypes();
  const [selected, setSelected] = useState<string | null>(null);
  const activeId = selected ?? types?.[0]?.id ?? null;
  const { data: rules, isLoading } = useListKeywordRules({ fraudTypeId: activeId ?? "" });
  const qc = useQueryClient();
  const del = useDeleteKeywordRule();
  const [open, setOpen] = useState<{ kind: "new" } | { kind: "edit"; rule: any } | null>(null);

  async function handleDelete(id: number) {
    if (!confirm("确定删除该规则？")) return;
    await del.mutateAsync({ id });
    qc.invalidateQueries({ queryKey: getListKeywordRulesQueryKey({ fraudTypeId: activeId ?? "" }) });
    toast.success("已删除");
  }

  return (
    <div className="grid grid-cols-12 gap-4">
      <Card className="col-span-4 p-3 bg-card border-card-border">
        <div className="text-xs uppercase tracking-wider text-muted-foreground px-2 pb-2">诈骗类型</div>
        <div className="space-y-1">
          {(types ?? []).map((t) => (
            <button
              key={t.id}
              onClick={() => setSelected(t.id)}
              className={`w-full text-left px-3 py-2 rounded-md flex items-center justify-between text-sm transition-all ${
                activeId === t.id ? "bg-primary/15 ring-1 ring-primary/30 text-foreground" : "hover-elevate text-muted-foreground"
              }`}
              data-testid={`fraud-type-${t.id}`}
            >
              <span className="font-medium tracking-tight">{t.name}</span>
              <Badge variant="outline" className="text-[10px]">{t.category}</Badge>
            </button>
          ))}
        </div>
      </Card>

      <Card className="col-span-8 p-5 bg-card border-card-border">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">{types?.find((t) => t.id === activeId)?.name ?? "—"} · 关键词规则</h3>
            <p className="text-xs text-muted-foreground mt-0.5">命中文案后按权重累计，最高得分类型胜出（阈值 5 分）</p>
          </div>
          <Dialog open={open?.kind === "new"} onOpenChange={(o) => setOpen(o ? { kind: "new" } : null)}>
            <DialogTrigger asChild>
              <Button size="sm" disabled={!activeId} data-testid="btn-new-rule"><Plus className="w-3.5 h-3.5 mr-1" />新增</Button>
            </DialogTrigger>
            {activeId && open?.kind === "new" && <RuleEditor fraudTypeId={activeId} onClose={() => setOpen(null)} />}
          </Dialog>
        </div>
        {isLoading ? (
          <div className="text-sm text-muted-foreground py-8 text-center">加载中...</div>
        ) : (rules ?? []).length === 0 ? (
          <div className="text-sm text-muted-foreground py-8 text-center">暂无规则</div>
        ) : (
          <div className="space-y-1.5">
            {(rules ?? []).map((r) => (
              <div key={r.id} className="flex items-center gap-3 p-3 rounded-lg bg-muted/20 hover-elevate" data-testid={`rule-${r.id}`}>
                <Badge variant="outline" className="font-mono w-12 justify-center tabular-nums">{r.weight}</Badge>
                <div className="flex-1 font-mono text-sm">{r.pattern}</div>
                {r.isRegex && <Badge className="bg-primary/20 text-primary border-primary/40">RE</Badge>}
                <Dialog open={open?.kind === "edit" && open.rule.id === r.id} onOpenChange={(o) => setOpen(o ? { kind: "edit", rule: r } : null)}>
                  <DialogTrigger asChild>
                    <button className="p-1.5 rounded-md hover-elevate text-muted-foreground" data-testid={`btn-edit-rule-${r.id}`}>
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </DialogTrigger>
                  {open?.kind === "edit" && open.rule.id === r.id && activeId && (
                    <RuleEditor fraudTypeId={activeId} onClose={() => setOpen(null)} initial={{ id: r.id, pattern: r.pattern, weight: r.weight, isRegex: r.isRegex }} />
                  )}
                </Dialog>
                <button onClick={() => handleDelete(r.id)} className="p-1.5 rounded-md hover-elevate text-destructive" data-testid={`btn-del-rule-${r.id}`}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function TheftTypePanel() {
  const { data: types } = useListTheftTypes();
  const update = useUpdateTheftType();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [keywords, setKeywords] = useState("");

  function startEdit(t: any) {
    setEditing(t.id);
    setKeywords(t.keywords.join(", "));
  }

  async function save(id: string) {
    const arr = keywords.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    await update.mutateAsync({ id, data: { keywords: arr } });
    qc.invalidateQueries({ queryKey: getListTheftTypesQueryKey() });
    setEditing(null);
    toast.success("已保存");
  }

  return (
    <div className="space-y-3">
      {(types ?? []).map((t) => (
        <Card key={t.id} className="p-4 bg-card border-card-border" data-testid={`theft-${t.id}`}>
          <div className="flex items-center gap-3 mb-2">
            <h4 className="text-sm font-semibold">{t.name}</h4>
            {t.isDefault && <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-400">默认兜底</Badge>}
            <button onClick={() => editing === t.id ? setEditing(null) : startEdit(t)} className="ml-auto text-xs text-primary hover:underline">
              {editing === t.id ? "取消" : "编辑关键词"}
            </button>
          </div>
          {editing === t.id ? (
            <div className="space-y-2">
              <Input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="逗号分隔" />
              <Button size="sm" onClick={() => save(t.id)}>保存</Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {t.keywords.map((k, i) => <Badge key={i} variant="outline" className="font-mono text-[11px]">{k}</Badge>)}
              {t.keywords.length === 0 && <span className="text-xs text-muted-foreground">无关键词（兜底类型）</span>}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

export default function RulesPage() {
  return (
    <div className="p-6 max-w-[1600px] mx-auto" data-testid="page-rules">
      <Tabs defaultValue="fraud">
        <TabsList className="mb-4">
          <TabsTrigger value="fraud">诈骗规则</TabsTrigger>
          <TabsTrigger value="theft">盗窃规则</TabsTrigger>
        </TabsList>
        <TabsContent value="fraud"><FraudTypePanel /></TabsContent>
        <TabsContent value="theft"><TheftTypePanel /></TabsContent>
      </Tabs>
    </div>
  );
}
