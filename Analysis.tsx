import { useCallback, useEffect, useMemo, useState } from "react";
import { useGetAnalysisOverview, useListFraudTypes } from "@workspace/api-client-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend,
  ComposedChart, Line,
} from "recharts";
import {
  Shield, AlertTriangle, FileBarChart2, Flame, ArrowRight,
  Users, MapPin, Layers, Lightbulb, ListChecks, MessageSquare,
  ClipboardList, Phone, ShieldAlert, ScanSearch, FileText, Send,
  Wrench, Banknote, Radar, UserCheck, Download, Filter,
} from "lucide-react";
import { toWan, compact } from "@/lib/format";

type TargetGroup = "" | "student" | "elder" | "female" | "merchant";
type CaseCategory = "" | "fraud" | "theft";

const TARGET_GROUP_LABELS: Record<Exclude<TargetGroup, "">, string> = {
  student: "在校学生",
  elder: "中老年(≥60)",
  female: "女性受害人",
  merchant: "个体/商户",
};

type RecipientKey = "education" | "telecom" | "bank" | "civil";
const RECIPIENT_TEMPLATES: Record<RecipientKey, {
  label: string;
  toName: string;
  targetGroup: TargetGroup;
  alertHighlights: string[];
  insightTitle: string;
  insightBody: string;
  nextSteps: { title: string; desc: string }[];
}> = {
  education: {
    label: "教育局 (校园诈骗)",
    toName: "市教育局",
    targetGroup: "student",
    alertHighlights: ["在校学生案件占比偏高", "刷单返利+游戏代充为主要手法", "校园定向宣讲缺口明显"],
    insightTitle: "建议教育系统配合事项",
    insightBody: "请教育局牵头各中小学/高校将反诈宣讲纳入开学第一课，重点针对刷单返利、虚假游戏代充、冒充客服三类口径开展专题教育。",
    nextSteps: [
      { title: "1. 校园专题宣讲", desc: "由教育局统一发文，要求各校每学期至少开展 1 次反诈专题课。" },
      { title: "2. 班主任群转发", desc: "由我局每周向各校班主任群推送 1 期典型案例（脱敏）。" },
      { title: "3. 家长端联动", desc: "通过家校群推送防骗提示，重点提示家长关注子女异常充值/转账行为。" },
      { title: "4. 案件月度回访", desc: "对涉学生案件由学校与社区民警共同回访，掌握后续心理与学业情况。" },
    ],
  },
  telecom: {
    label: "通信管理局 (涉诈号码)",
    toName: "省通信管理局 / 三大运营商",
    targetGroup: "",
    alertHighlights: ["FaceTime / 境外号码占比突出", "屏幕共享导流明显", "短信链接钓鱼回升"],
    insightTitle: "建议通信行业配合事项",
    insightBody: "请通信管理局督导三大运营商加强境外来电与 FaceTime 风险提示，对涉诈号码、网址进行实时阻断和回呼提醒。",
    nextSteps: [
      { title: "1. 境外来电二次提醒", desc: "落实 +xx 开头境外来电语音提示和 APP 弹窗预警。" },
      { title: "2. 涉诈号码即时关停", desc: "对我局共享的涉诈号码 30 分钟内完成关停反馈。" },
      { title: "3. 钓鱼短信链接拦截", desc: "对短信网关接入诈骗 URL 库实时拦截。" },
      { title: "4. 屏幕共享风险提示", desc: "在主流通讯/会议 App 内增加屏幕共享前的风险二次确认。" },
    ],
  },
  bank: {
    label: "银行业协会 (资金拦截)",
    toName: "市银行业协会 / 各商业银行",
    targetGroup: "",
    alertHighlights: ["银行转账+第三方支付为主要资金通道", "大额单笔出账风险点突出", "可疑账户复用率偏高"],
    insightTitle: "建议银行业配合事项",
    insightBody: "请银行业协会牵头各成员行加强大额转账风控和柜面/手机银行的反诈劝阻，对疑似涉诈账户实施延时到账和复合验证。",
    nextSteps: [
      { title: "1. 大额转账延时", desc: "≥5 万单笔陌生收款人转账默认 24 小时延时到账并二次确认。" },
      { title: "2. 柜面反诈话术", desc: "对老年人 ≥1 万取现/转账，柜员需主动询问用途并签字确认。" },
      { title: "3. 涉诈账户共享", desc: "我局每日推送涉案账户清单，各行 2 小时内完成止付。" },
      { title: "4. 异常登录预警", desc: "对手机银行异地异常登录后大额转账触发反诈电话回访。" },
    ],
  },
  civil: {
    label: "民政局 (老年人/弱势)",
    toName: "市民政局 / 老龄办",
    targetGroup: "elder",
    alertHighlights: ["老年人受害金额单案高", "保健品/养老投资类抬头", "独居老人风险敞口大"],
    insightTitle: "建议民政系统配合事项",
    insightBody: "请民政局牵头社区/居委会和养老机构对辖区老年人开展防诈走访，重点排查独居/失能老人，建立\"一户一册\"风险档案。",
    nextSteps: [
      { title: "1. 社区入户走访", desc: "由社区网格员每月走访辖区 60 岁以上独居老人，发放反诈手册。" },
      { title: "2. 养老机构宣讲", desc: "对养老院/日间照料中心每季度开展 1 次反诈专题。" },
      { title: "3. 子女联系机制", desc: "通过民政信息系统取得子女联系方式，发现风险及时通知。" },
      { title: "4. 高发口径预警", desc: "针对保健品消费、虚假养老投资等口径建立社区预警网。" },
    ],
  },
};

const COLORS = ["#6366f1", "#10b981", "#f59e0b", "#ef4444", "#0ea5e9", "#a855f7", "#ec4899", "#14b8a6", "#f97316", "#84cc16", "#eab308", "#22d3ee"];
const STORAGE_KEY = "analysis-report-text-v1";

type EditableText = {
  title: string;
  subtitle: string;
  alertLead: string;
  alertHighlights: string[];
  trendInsightFrom: string;
  trendInsightTo: string;
  trendInsightDesc: string;
  donutFootnote: string;
  flowSteps: { title: string; desc: string }[];
  toolChain: { name: string; count: string }[];
  moneyChannels: { name: string; count: string }[];
  interceptionSteps: { title: string; subtitle: string; rate: string }[];
  timelineSteps: { title: string; desc: string }[];
  insightCards: { title: string; body: string }[];
  problems: { title: string; desc: string }[];
  nextSteps: { title: string; desc: string }[];
};

const DEFAULT_TEXT: EditableText = {
  title: "辖区电信网络诈骗与盗窃案件研判分析",
  subtitle: "REGIONAL FRAUD & THEFT CASE ANALYTICS",
  alertLead: "重要发现",
  alertHighlights: [
    "刷单返利占比 38.1%",
    "冒充公检法案均 23.4 万",
    "高风险案件 6 起 待复核 7 起",
  ],
  trendInsightFrom: "本期高发口径占比 25.0%",
  trendInsightTo: "次高口径占比 65.2%",
  trendInsightDesc: "面上防控有效，但学生群体正成为最突出短板，建议同步加强校园定向宣讲。",
  donutFootnote: "≤30 岁占多数 · 最小受害人 18 岁 · 60 岁以上需重点防护",
  flowSteps: [
    { title: "信息接触", desc: "受害人通过电话、短信、社交平台接触可疑信息" },
    { title: "建立信任", desc: "对方以\"客服\"\"公检法\"\"投资专家\"等身份获取信任" },
    { title: "诱导转账", desc: "以\"清查资金\"\"刷单返利\"\"投资稳赚\"为由要求转账" },
    { title: "失联跑路", desc: "对方收款后立即失联，受害人意识到被骗后报警" },
  ],
  toolChain: [
    { name: "FaceTime 来电 → 加微信/QQ → 屏幕共享/视频通话 → 转账", count: "31" },
    { name: "B站/抖音引流 → QQ 群组 → 宣传发奖金 → 转账", count: "10" },
    { name: "陌陌 → FaceTime → 微信 → 转账", count: "5" },
    { name: "游戏平台引流 → QQ → 宣传公检法 → 转账", count: "3" },
    { name: "回贷/呗呗/花呗 → QQ/微信 → 宣传警察 → 转账", count: "6" },
  ],
  moneyChannels: [
    { name: "银行转账", count: "49" },
    { name: "第三方支付", count: "34" },
    { name: "微信转账", count: "28" },
    { name: "支付宝", count: "10" },
    { name: "Apple Pay/ID", count: "8" },
  ],
  interceptionSteps: [
    { title: "预防出击", subtitle: "FaceTime 36 起", rate: "35.4%" },
    { title: "跨平台共享", subtitle: "电信运营商日发现", rate: "" },
    { title: "屏幕共享提权", subtitle: "屏幕共享率 43.8%", rate: "43.8%" },
    { title: "转账高发段", subtitle: "实时拦截 + 反诈劝阻", rate: "" },
    { title: "二次围捕", subtitle: "案件回访与证据闭合", rate: "" },
  ],
  timelineSteps: [
    { title: "数据接入", desc: "每日侦办警情材料结构化导入" },
    { title: "三裁判机制", desc: "规则主审 + 副审A(覆盖) + 副审B(强信号) 加权裁决" },
    { title: "风险分级", desc: "按金额、类型、一致性输出 高/中/低 风险与置信度" },
    { title: "人工闭环", desc: "复核反馈写入 review_feedback 形成审核轨迹" },
  ],
  insightCards: [
    { title: "高发口径", body: "刷单返利、虚假投资、冒充公检法 是金额与频次双高的核心口径，应作为日常宣传与拦截重点。" },
    { title: "重点人群", body: "中老年与在校学生是冒充公检法、虚假征信的主要受害群体，需联合社区、校园开展定向宣讲。" },
    { title: "重点区域", body: "案件分布与人口密度强相关，城区与重点商圈周边发案明显高于其他区域，应加强网格预警。" },
    { title: "处置建议", body: "对置信度低或三方分歧的案件统一进入待复核队列，由值班长 24 小时内确认分类与口径。" },
  ],
  problems: [
    { title: "1. 关键词规则覆盖有限", desc: "面对全新作案手法（话术、新型 App 名称）必须人工补充规则，无法自学习。" },
    { title: "2. 接触式判定存在误差", desc: "遇到混合表述（如\"在微信上约线下当面交易\"）现有启发式可能判错，需结合人工。" },
    { title: "3. 部分县区数据稀疏", desc: "样本量较小的县区，分布与排名仅供参考，月度趋势需累积更多数据后再下结论。" },
  ],
  nextSteps: [
    { title: "完善关键词与强信号库", desc: "由刑侦研判岗每周维护一次关键词权重表与副审B强信号短语库。" },
    { title: "打通区/市/县三级数据", desc: "推进与各分县局案件库的数据对接，统一字段与脱敏标准。" },
    { title: "上线人工复核闭环看板", desc: "把复核反馈率、推翻率、平均处置时长纳入管理看板，形成质量回路。" },
    { title: "面向重点人群定向宣讲", desc: "结合分析结论，每月输出 1 期面向中老年/学生/商户的反诈宣讲材料。" },
  ],
};

function loadText(): EditableText {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TEXT;
    const parsed = JSON.parse(raw) as Partial<EditableText>;
    return { ...DEFAULT_TEXT, ...parsed };
  } catch {
    return DEFAULT_TEXT;
  }
}

function Editable({ value, onChange, className, multiline, placeholder }: {
  value: string; onChange: (v: string) => void; className?: string; multiline?: boolean; placeholder?: string;
}) {
  const base = "w-full bg-transparent outline-none focus:ring-2 focus:ring-primary/40 rounded px-1 -mx-1 transition";
  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${base} resize-none ${className ?? ""}`}
        rows={Math.max(2, value.split("\n").length)}
      />
    );
  }
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`${base} ${className ?? ""}`}
    />
  );
}

function SectionTitle({ icon: Icon, title, hint }: { icon: React.ComponentType<{ className?: string }>; title: string; hint?: string }) {
  return (
    <div className="flex items-center gap-3 mb-4">
      <div className="w-8 h-8 rounded-lg bg-primary/15 ring-1 ring-primary/40 flex items-center justify-center">
        <Icon className="w-4 h-4 text-primary" />
      </div>
      <div>
        <div className="text-base font-semibold tracking-tight">{title}</div>
        {hint && <div className="text-[11px] text-muted-foreground tracking-wider uppercase">{hint}</div>}
      </div>
    </div>
  );
}

function KpiCard({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent: string }) {
  return (
    <Card className="p-4 bg-card border-card-border relative overflow-hidden">
      <div className={`absolute -right-6 -top-6 w-24 h-24 rounded-full blur-2xl opacity-25 ${accent}`} />
      <div className="relative">
        <div className="text-[11px] tracking-wider uppercase text-muted-foreground font-medium">{label}</div>
        <div className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums">{value}</div>
        {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
      </div>
    </Card>
  );
}

function riskBadge(level: string | null) {
  if (level === "high") return <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-500/15 text-red-400 ring-1 ring-red-500/40">高</span>;
  if (level === "medium") return <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/40">中</span>;
  if (level === "low") return <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/40">低</span>;
  return <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-muted text-muted-foreground">—</span>;
}

const TIMELINE_ICONS = [ClipboardList, ScanSearch, ShieldAlert, MessageSquare];
const FLOW_ICONS = [Phone, Users, Send, FileText];

export default function AnalysisPage() {
  const [text, setText] = useState<EditableText>(() => loadText());
  const [editMode, setEditMode] = useState(false);
  const [recipient, setRecipient] = useState<string>(() => localStorage.getItem("analysis-recipient-v1") ?? "");
  const [caseCategory, setCaseCategory] = useState<CaseCategory>("");
  const [fraudTypeId, setFraudTypeId] = useState<string>("");
  const [targetGroup, setTargetGroup] = useState<TargetGroup>("");
  // 默认专题区间: 本年 1 月 1 日 至 今天
  const fmtLocal = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const [startTime, setStartTime] = useState<string>(() => fmtLocal(new Date(new Date().getFullYear(), 0, 1, 0, 0)));
  const [endTime, setEndTime] = useState<string>(() => fmtLocal(new Date()));

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(text));
  }, [text]);
  useEffect(() => {
    localStorage.setItem("analysis-recipient-v1", recipient);
  }, [recipient]);

  const queryParams = useMemo(() => {
    const p: Record<string, string> = {};
    if (caseCategory) p.caseCategory = caseCategory;
    if (fraudTypeId) p.fraudTypeId = fraudTypeId;
    if (targetGroup) p.targetGroup = targetGroup;
    if (startTime) p.startTime = new Date(startTime).toISOString();
    if (endTime) p.endTime = new Date(endTime).toISOString();
    return p;
  }, [caseCategory, fraudTypeId, targetGroup, startTime, endTime]);

  const { data, isLoading } = useGetAnalysisOverview(queryParams);
  const { data: fraudTypesData } = useListFraudTypes();
  const fraudTypes = fraudTypesData ?? [];

  const applyTemplate = useCallback((key: RecipientKey) => {
    const t = RECIPIENT_TEMPLATES[key];
    setRecipient(t.toName);
    setCaseCategory("fraud");
    setTargetGroup(t.targetGroup);
    setText((prev) => ({
      ...prev,
      alertHighlights: t.alertHighlights,
      insightCards: [
        { title: t.insightTitle, body: t.insightBody },
        ...prev.insightCards.slice(1),
      ],
      nextSteps: t.nextSteps,
    }));
  }, []);

  const exportMarkdown = useCallback(() => {
    if (!data) return;
    const k = data.kpis;
    const lines: string[] = [];
    lines.push(`# ${text.title}`);
    lines.push("");
    if (recipient) lines.push(`**通报对象：** ${recipient}`);
    lines.push(`**统计区间：** ${data.range.start.slice(0, 10)} ~ ${data.range.end.slice(0, 10)}`);
    const filterDesc: string[] = [];
    if (caseCategory) filterDesc.push(`案件类型=${caseCategory === "fraud" ? "诈骗" : "盗窃"}`);
    if (fraudTypeId) filterDesc.push(`诈骗类型=${fraudTypes.find((f) => f.id === fraudTypeId)?.name ?? fraudTypeId}`);
    if (targetGroup) filterDesc.push(`重点人群=${TARGET_GROUP_LABELS[targetGroup as Exclude<TargetGroup, "">]}`);
    if (filterDesc.length) lines.push(`**筛选条件：** ${filterDesc.join(" · ")}`);
    lines.push("");
    lines.push(`## ${text.alertLead}`);
    text.alertHighlights.forEach((h) => lines.push(`- ${h}`));
    lines.push("");
    lines.push(`## 一、关键指标`);
    lines.push(`- 案件总数：**${k.totalCases}** 起`);
    lines.push(`- 涉案金额：**${toWan(k.totalAmount)} 万元**`);
    lines.push(`- 诈骗：${k.fraudCount} 起 · 盗窃：${k.theftCount} 起`);
    lines.push(`- 高风险：${k.highRiskCount} 起 · 待复核：${k.needsReviewCount} 起`);
    lines.push(`- 三方裁判一致率：${(k.agreementRate * 100).toFixed(1)}%`);
    lines.push("");
    if (data.fraudTypeDist.length) {
      lines.push(`## 二、诈骗类型分布`);
      lines.push(`| 类型 | 件数 | 涉案金额(万) |`);
      lines.push(`| --- | ---: | ---: |`);
      data.fraudTypeDist.slice(0, 10).forEach((r) => {
        lines.push(`| ${r.name} | ${r.count} | ${toWan(r.amount)} |`);
      });
      lines.push("");
    }
    if (data.districtDist.length) {
      lines.push(`## 三、各县市区分布`);
      lines.push(`| 县市区 | 总数 | 诈骗 | 盗窃 | 涉案金额(万) | 高风险 | 待复核 |`);
      lines.push(`| --- | ---: | ---: | ---: | ---: | ---: | ---: |`);
      data.districtDist.slice(0, 12).forEach((d) => {
        lines.push(`| ${d.district} | ${d.count} | ${d.fraud} | ${d.theft} | ${toWan(d.amount)} | ${d.highRisk} | ${d.needsReview} |`);
      });
      lines.push("");
    }
    if (data.topPatterns.length) {
      lines.push(`## 四、高频触发关键词`);
      data.topPatterns.forEach((p, i) => lines.push(`${i + 1}. ${p.keyword} — ${p.count} 次`));
      lines.push("");
    }
    if (data.demographics && data.demographics.withDemographicsCount > 0) {
      lines.push(`## 五、受害人画像（${data.demographics.withDemographicsCount} 起含画像数据）`);
      if (data.demographics.ageDist.length) {
        lines.push(`**年龄段：** ` + data.demographics.ageDist.map((a) => `${a.bucket} ${a.count}`).join(" · "));
      }
      if (data.demographics.genderDist.length) {
        lines.push(`**性别：** ` + data.demographics.genderDist.map((g) => `${g.gender} ${g.count}`).join(" · "));
      }
      if (data.demographics.occupationDist.length) {
        lines.push(`**职业 TOP：** ` + data.demographics.occupationDist.slice(0, 5).map((o) => `${o.occupation} ${o.count}`).join(" · "));
      }
      lines.push("");
    }
    lines.push(`## 六、典型作案流程`);
    text.flowSteps.forEach((s, i) => lines.push(`${i + 1}. **${s.title}** — ${s.desc}`));
    lines.push("");
    lines.push(`## 七、关键洞察`);
    text.insightCards.forEach((c, i) => lines.push(`### 0${i + 1} ${c.title}\n${c.body}\n`));
    lines.push(`## 八、下一步工作`);
    text.nextSteps.forEach((s, i) => lines.push(`${i + 1}. **${s.title}** — ${s.desc}`));
    lines.push("");
    lines.push(`---`);
    lines.push(`*本报告由"警务智能研判工作台"自动生成 · 数据脱敏保留*`);
    const md = lines.join("\n");
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    const recipientSlug = recipient ? `-${recipient.replace(/[\\/\s]/g, "")}` : "";
    a.href = url;
    a.download = `专题分析报告${recipientSlug}-${stamp}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [data, text, recipient, caseCategory, fraudTypeId, targetGroup, fraudTypes]);

  const monthlyAgg = useMemo(() => {
    if (!data?.trend) return [];
    return data.trend.map((d) => ({
      day: d.day,
      诈骗: d.fraud,
      盗窃: d.theft,
      金额万元: Number((d.amount / 10000).toFixed(2)),
    }));
  }, [data]);

  const fraudPie = data?.fraudTypeDist?.slice(0, 8) ?? [];
  const districtBars = data?.districtDist ?? [];
  const topPatterns = data?.topPatterns ?? [];
  const districtTable = districtBars.slice(0, 12);

  // 核心结论：从现有数据派生，不依赖额外后端字段
  const coreFindings = useMemo(() => {
    if (!data) return null;
    const total = data.kpis.totalCases || 0;
    const totalAmount = data.kpis.totalAmount || 0;
    const avgLossWan = total > 0 ? (totalAmount / total / 10000) : 0;
    // TOP3 区县占比
    const top3 = (data.districtDist ?? []).slice(0, 3);
    const top3Sum = top3.reduce((s, d) => s + d.count, 0);
    const top3Share = total > 0 ? (top3Sum / total) : 0;
    const top3Names = top3.map((d) => d.district).join("·") || "—";
    // 性别占比（基于含画像数据的样本）
    const demo = data.demographics;
    const demoTotal = demo?.withDemographicsCount ?? 0;
    const female = demo?.genderDist.find((g) => g.gender === "女")?.count ?? 0;
    const male = demo?.genderDist.find((g) => g.gender === "男")?.count ?? 0;
    const genderBase = female + male;
    const femaleShare = genderBase > 0 ? female / genderBase : 0;
    // 涉未成年人 (≤17 岁三档)
    const minorBuckets = ["≤13岁(小学生)", "14-15岁(初中)", "16-17岁(高中)"];
    const minorCount = (demo?.ageDist ?? []).filter((a) => minorBuckets.includes(a.bucket)).reduce((s, a) => s + a.count, 0);
    const minorShareOfDemo = demoTotal > 0 ? minorCount / demoTotal : 0;
    // 高发口径 TOP1
    const topType = data.fraudTypeDist[0];
    const topTypeShare = data.kpis.fraudCount > 0 && topType ? topType.count / data.kpis.fraudCount : 0;
    return {
      avgLossWan, top3Share, top3Names,
      femaleShare, female, genderBase,
      minorCount, minorShareOfDemo, demoTotal,
      topTypeName: topType?.name ?? "—", topTypeCount: topType?.count ?? 0, topTypeShare,
    };
  }, [data]);

  const periodLabel = data ? `${data.range.start.slice(0, 10)} 至 ${data.range.end.slice(0, 10)}` : "";

  if (isLoading || !data) {
    return (
      <div className="p-6 max-w-[1400px] mx-auto space-y-6">
        <Skeleton className="h-32 w-full" />
        <div className="grid grid-cols-2 gap-6">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  const { kpis } = data;

  return (
    <div className="p-6 max-w-[1400px] mx-auto" data-testid="page-analysis">
      {/* 顶部操作条（去掉"查看/编辑模式"提示，更接近汇报材料） */}
      <div className="flex items-center justify-end mb-3">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={exportMarkdown} data-testid="button-export-md">
            <Download className="w-3.5 h-3.5 mr-1" />导出 Markdown
          </Button>
          <Button
            size="sm"
            variant={editMode ? "default" : "outline"}
            onClick={() => setEditMode((v) => !v)}
            data-testid="button-toggle-edit"
          >
            {editMode ? "完成编辑" : "编辑文字结论"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (confirm("恢复全部文字到默认模板？")) setText(DEFAULT_TEXT);
            }}
          >
            恢复默认
          </Button>
        </div>
      </div>

      {/* === 筛选 + 通报对象 === */}
      <Card className="p-4 bg-card border-card-border mb-4" data-testid="card-filters">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="w-4 h-4 text-primary" />
          <div className="text-sm font-semibold">专题筛选</div>
          <span className="text-[11px] text-muted-foreground">- 缩小到目标范围后再生成专项通报</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <Label className="text-[11px] text-muted-foreground">案件类型</Label>
            <select
              value={caseCategory}
              onChange={(e) => setCaseCategory(e.target.value as CaseCategory)}
              className="mt-1 w-full h-9 px-2 rounded-md bg-background border border-input text-sm"
              data-testid="select-case-category"
            >
              <option value="">全部</option>
              <option value="fraud">诈骗</option>
              <option value="theft">盗窃</option>
            </select>
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">诈骗类型</Label>
            <select
              value={fraudTypeId}
              onChange={(e) => setFraudTypeId(e.target.value)}
              className="mt-1 w-full h-9 px-2 rounded-md bg-background border border-input text-sm"
              data-testid="select-fraud-type"
            >
              <option value="">全部</option>
              {fraudTypes.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">重点人群</Label>
            <select
              value={targetGroup}
              onChange={(e) => setTargetGroup(e.target.value as TargetGroup)}
              className="mt-1 w-full h-9 px-2 rounded-md bg-background border border-input text-sm"
              data-testid="select-target-group"
            >
              <option value="">全部</option>
              <option value="student">在校学生</option>
              <option value="elder">中老年(≥60)</option>
              <option value="female">女性</option>
              <option value="merchant">个体/商户</option>
            </select>
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">起始时间</Label>
            <Input type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">截止时间</Label>
            <Input type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">通报对象</Label>
            <Input
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="如 市教育局"
              className="mt-1 h-9 text-sm"
              data-testid="input-recipient"
            />
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2 flex-wrap">
          <span className="text-[11px] text-muted-foreground"><UserCheck className="inline w-3.5 h-3.5 mr-1" />一键通报模板：</span>
          {(Object.keys(RECIPIENT_TEMPLATES) as RecipientKey[]).map((k) => (
            <Button
              key={k}
              size="sm"
              variant="outline"
              onClick={() => applyTemplate(k)}
              className="h-7 text-xs"
              data-testid={`button-template-${k}`}
            >
              {RECIPIENT_TEMPLATES[k].label}
            </Button>
          ))}
        </div>
      </Card>

      {/* === Title bar === */}
      <Card className="bg-gradient-to-br from-indigo-950/60 via-card to-card border-primary/30 p-6 relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full bg-primary/30 blur-3xl opacity-50" />
        <div className="relative flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-primary/20 ring-1 ring-primary/50 flex items-center justify-center shrink-0">
            <Shield className="w-6 h-6 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            {editMode ? (
              <Editable value={text.title} onChange={(v) => setText({ ...text, title: v })} className="text-2xl font-bold tracking-tight" />
            ) : (
              <div className="text-2xl font-bold tracking-tight">{text.title}</div>
            )}
            {editMode ? (
              <Editable value={text.subtitle} onChange={(v) => setText({ ...text, subtitle: v })} className="mt-1 text-[11px] text-muted-foreground tracking-[0.2em] uppercase" />
            ) : (
              <div className="mt-1 text-[11px] text-muted-foreground tracking-[0.2em] uppercase">{text.subtitle}</div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30">专题区间 {periodLabel}</span>
              {caseCategory && <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30">{caseCategory === "fraud" ? "仅诈骗" : "仅盗窃"}</span>}
              {fraudTypeId && <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30">类型筛选</span>}
              {targetGroup && <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30">重点人群: {targetGroup === "student" ? "学生" : targetGroup === "elder" ? "老人" : targetGroup === "female" ? "女性" : "个体户"}</span>}
              {recipient && <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">通报对象: {recipient}</span>}
            </div>
          </div>
        </div>
        <div className="relative mt-4 flex items-center gap-3 px-4 py-3 rounded-lg bg-red-500/10 ring-1 ring-red-500/40">
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
          {editMode ? (
            <Editable value={text.alertLead} onChange={(v) => setText({ ...text, alertLead: v })} className="text-sm font-bold text-red-300 shrink-0 w-24" />
          ) : (
            <div className="text-sm font-bold text-red-300 shrink-0">{text.alertLead}</div>
          )}
          <div className="h-5 w-px bg-red-500/30 shrink-0" />
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 flex-1">
            {text.alertHighlights.map((h, i) => editMode ? (
              <Editable
                key={i}
                value={h}
                onChange={(v) => { const arr = [...text.alertHighlights]; arr[i] = v; setText({ ...text, alertHighlights: arr }); }}
                className="text-sm font-semibold text-red-200 min-w-[12rem]"
              />
            ) : (
              <span key={i} className="text-sm font-semibold text-red-200">{h}</span>
            ))}
          </div>
        </div>
      </Card>

      {/* === 核心结论 === */}
      {coreFindings && (
        <Card className="mt-6 p-5 bg-gradient-to-br from-rose-950/40 via-card to-card border-rose-500/40 ring-1 ring-rose-500/30" data-testid="card-core-findings">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-lg bg-rose-500/20 ring-1 ring-rose-500/40 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-rose-300" />
            </div>
            <div className="flex-1">
              <div className="text-base font-bold text-rose-100">核心结论</div>
              <div className="text-[11px] text-rose-300/70 tracking-wider uppercase">KEY FINDINGS · 一眼看到结论，再看证据</div>
            </div>
            <div className="text-[11px] text-muted-foreground hidden md:block">区间 {periodLabel}</div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="p-3 rounded-lg bg-card/60 ring-1 ring-rose-500/20">
              <div className="text-[11px] text-muted-foreground">全市案件总量</div>
              <div className="mt-1 text-2xl font-bold tabular-nums">{kpis.totalCases} <span className="text-xs text-muted-foreground font-normal">起</span></div>
              <div className="mt-1 text-[11px] text-muted-foreground">诈骗 {kpis.fraudCount} · 盗窃 {kpis.theftCount}</div>
            </div>
            <div className="p-3 rounded-lg bg-card/60 ring-1 ring-amber-500/20">
              <div className="text-[11px] text-muted-foreground">涉案金额合计</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-amber-300">{toWan(kpis.totalAmount)} <span className="text-xs text-muted-foreground font-normal">万</span></div>
              <div className="mt-1 text-[11px] text-muted-foreground">案均 {coreFindings.avgLossWan.toFixed(2)} 万/起</div>
            </div>
            <div className="p-3 rounded-lg bg-card/60 ring-1 ring-rose-500/20">
              <div className="text-[11px] text-muted-foreground">涉未成年人</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-rose-300">{coreFindings.minorCount} <span className="text-xs text-muted-foreground font-normal">起</span></div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                {coreFindings.demoTotal > 0
                  ? `占含画像样本 ${(coreFindings.minorShareOfDemo * 100).toFixed(1)}%`
                  : "导入画像字段后自动统计"}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-card/60 ring-1 ring-pink-500/20">
              <div className="text-[11px] text-muted-foreground">女性受害人占比</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-pink-300">
                {coreFindings.genderBase > 0 ? `${(coreFindings.femaleShare * 100).toFixed(1)}%` : "—"}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                {coreFindings.genderBase > 0
                  ? `女 ${coreFindings.female} / 男 ${coreFindings.genderBase - coreFindings.female}`
                  : "导入画像字段后自动统计"}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-card/60 ring-1 ring-indigo-500/20">
              <div className="text-[11px] text-muted-foreground">案件集中度 TOP3 区县</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-indigo-300">
                {(coreFindings.top3Share * 100).toFixed(0)}<span className="text-base">%</span>
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground truncate">{coreFindings.top3Names}</div>
            </div>
          </div>
          <div className="mt-3 px-3 py-2 rounded-md bg-rose-500/5 ring-1 ring-rose-500/20 text-xs text-rose-100/90 leading-relaxed">
            <span className="font-semibold text-rose-200">研判判断：</span>
            高发口径为「{coreFindings.topTypeName}」共 {coreFindings.topTypeCount} 起
            （占诈骗类 {(coreFindings.topTypeShare * 100).toFixed(1)}%）；
            {coreFindings.demoTotal > 0 && coreFindings.minorCount > 0 && `涉未成年人 ${coreFindings.minorCount} 起，需重点关注校园定向预警；`}
            {coreFindings.genderBase > 0 && coreFindings.femaleShare >= 0.5 && `女性受害人占比偏高（${(coreFindings.femaleShare * 100).toFixed(0)}%），建议社区+银行端联合劝阻；`}
            案件主要集中于 {coreFindings.top3Names}，建议优先在上述区域投放反诈资源。
          </div>
        </Card>
      )}

      {/* === KPI cards (研判质量) === */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
        <KpiCard label="高风险案件" value={String(kpis.highRiskCount)} sub={`占比 ${kpis.totalCases ? Math.round((kpis.highRiskCount / kpis.totalCases) * 100) : 0}%`} accent="bg-red-500" />
        <KpiCard label="待人工复核" value={String(kpis.needsReviewCount)} sub="三方分歧或弱信号样本" accent="bg-amber-500" />
        <KpiCard label="三方一致率" value={`${(kpis.agreementRate * 100).toFixed(1)}%`} sub="规则+副审A+副审B" accent="bg-emerald-500" />
        <KpiCard label="专题区间" value={periodLabel.replace(/\d{4}-/g, "")} sub={`共 ${Math.max(1, Math.round((new Date(data.range.end).getTime() - new Date(data.range.start).getTime()) / 86400000))} 天`} accent="bg-indigo-500" />
      </div>

      {/* === 趋势 + 类型分布 === */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mt-6">
        <Card className="p-5 bg-card border-card-border lg:col-span-3">
          <SectionTitle icon={FileBarChart2} title="案件入库趋势（按天）" hint="DAILY TREND" />
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlyAgg}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="day" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="left" dataKey="诈骗" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="盗窃" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="金额万元" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {/* Insight callout */}
          <div className="mt-3 flex items-center gap-3 px-3 py-2.5 rounded-lg bg-amber-500/5 ring-1 ring-amber-500/30">
            {editMode ? (
              <Editable value={text.trendInsightFrom} onChange={(v) => setText({ ...text, trendInsightFrom: v })} className="text-base font-bold text-foreground shrink-0 w-44" />
            ) : (
              <div className="text-base font-bold text-foreground shrink-0">{text.trendInsightFrom}</div>
            )}
            <ArrowRight className="w-4 h-4 text-amber-400 shrink-0" />
            {editMode ? (
              <Editable value={text.trendInsightTo} onChange={(v) => setText({ ...text, trendInsightTo: v })} className="text-base font-bold text-amber-300 shrink-0 w-44" />
            ) : (
              <div className="text-base font-bold text-amber-300 shrink-0">{text.trendInsightTo}</div>
            )}
            {editMode ? (
              <Editable value={text.trendInsightDesc} onChange={(v) => setText({ ...text, trendInsightDesc: v })} className="text-xs text-muted-foreground leading-relaxed flex-1" multiline />
            ) : (
              <div className="text-xs text-muted-foreground leading-relaxed flex-1">{text.trendInsightDesc}</div>
            )}
          </div>
        </Card>
        <Card className="p-5 bg-card border-card-border lg:col-span-2">
          <SectionTitle icon={Layers} title="诈骗类型分布" hint="FRAUD CATEGORY" />
          <div className="h-72 flex items-center gap-2">
            <div className="flex-1 h-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                  <Pie data={fraudPie} dataKey="count" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={88} paddingAngle={2}>
                    {fraudPie.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} stroke="none" />)}
                  </Pie>
                  <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="w-32 shrink-0 space-y-1.5 text-xs">
              {fraudPie.map((p, i) => {
                const total = fraudPie.reduce((s, x) => s + x.count, 0) || 1;
                return (
                  <div key={p.id} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: COLORS[i % COLORS.length] }} />
                    <span className="truncate flex-1">{p.name}</span>
                    <span className="tabular-nums font-medium">{p.count}</span>
                    <span className="tabular-nums text-muted-foreground w-8 text-right">{Math.round((p.count / total) * 100)}%</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-2 px-3 py-2 rounded-md bg-muted/30 text-[11px] text-muted-foreground text-center">
            {editMode ? (
              <Editable value={text.donutFootnote} onChange={(v) => setText({ ...text, donutFootnote: v })} className="text-[11px] text-center" />
            ) : text.donutFootnote}
          </div>
        </Card>
      </div>

      {/* === 受害人画像 === */}
      <Card className="p-5 bg-card border-card-border mt-6" data-testid="card-demographics">
        <SectionTitle icon={UserCheck} title="受害人画像（年龄/性别/职业）" hint="VICTIM DEMOGRAPHICS" />
        {data.demographics && data.demographics.withDemographicsCount > 0 ? (
          <>
            <div className="text-[11px] text-muted-foreground mb-3">
              筛选范围内 {data.demographics.withDemographicsCount} 起案件含画像数据 · 字段缺失的案件不计入下方分布
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="text-xs font-semibold mb-2">年龄段分布</div>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.demographics.ageDist}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="bucket" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={50} />
                      <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} />
                      <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
                      <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold mb-2">性别分布</div>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={data.demographics.genderDist} dataKey="count" nameKey="gender" cx="50%" cy="50%" innerRadius={32} outerRadius={64} label={(e: { gender?: string; count?: number }) => `${e.gender ?? ""} ${e.count ?? 0}`}>
                        {data.demographics.genderDist.map((g, i) => (
                          <Cell key={g.gender} fill={g.gender === "女" ? "#ec4899" : i === 0 ? "#0ea5e9" : COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold mb-2">高危职业 TOP10</div>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {data.demographics.occupationDist.length === 0 && <div className="text-xs text-muted-foreground">暂无</div>}
                  {data.demographics.occupationDist.map((o, i) => {
                    const max = data.demographics.occupationDist[0]?.count ?? 1;
                    const pct = (o.count / max) * 100;
                    return (
                      <div key={o.occupation} className="flex items-center gap-2 text-xs">
                        <div className="w-20 truncate">{o.occupation}</div>
                        <div className="flex-1 h-2 rounded bg-muted/40 overflow-hidden">
                          <div className="h-full rounded" style={{ width: `${pct}%`, background: COLORS[i % COLORS.length] }} />
                        </div>
                        <div className="w-8 text-right tabular-nums font-medium">{o.count}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="px-4 py-6 rounded-md bg-muted/30 text-xs text-muted-foreground">
            <div className="font-medium text-foreground/70 mb-1">⚠ 当前筛选范围内的案件未填录受害人 年龄/性别/职业 字段</div>
            <div>请在导入 Excel 时包含「年龄」「性别」「职业」三列，系统会自动识别表头并入库；
            字段齐全后此处将自动展示年龄段、性别、职业 TOP 分布，并支持「重点人群」筛选。</div>
          </div>
        )}
      </Card>

      {/* === 各县市区分布 === */}
      <Card className="p-5 bg-card border-card-border mt-6">
        <SectionTitle icon={MapPin} title="各县市区案件量与金额" hint="DISTRICT BREAKDOWN" />
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={districtBars} layout="vertical" margin={{ left: 50, right: 30 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
              <XAxis type="number" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
              <YAxis type="category" dataKey="district" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} width={70} />
              <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="fraud" name="诈骗" stackId="a" fill="#6366f1" radius={[0, 0, 0, 0]} />
              <Bar dataKey="theft" name="盗窃" stackId="a" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* === 典型作案流程 === */}
      <Card className="p-6 bg-card border-card-border mt-6">
        <SectionTitle icon={ArrowRight} title="典型作案流程" hint="ATTACK PATTERN" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 relative">
          {text.flowSteps.map((s, i) => {
            const Icon = FLOW_ICONS[i] ?? Phone;
            return (
              <div key={i} className="relative">
                <div className="px-4 py-4 rounded-lg bg-gradient-to-br from-primary/10 to-card ring-1 ring-primary/30 h-full">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-7 h-7 rounded-md bg-primary/20 ring-1 ring-primary/40 flex items-center justify-center text-[11px] font-bold text-primary">{i + 1}</div>
                    <Icon className="w-4 h-4 text-primary" />
                  </div>
                  {editMode ? (
                    <>
                      <Editable value={s.title} onChange={(v) => { const arr = [...text.flowSteps]; arr[i] = { ...arr[i]!, title: v }; setText({ ...text, flowSteps: arr }); }} className="text-sm font-semibold" />
                      <Editable value={s.desc} onChange={(v) => { const arr = [...text.flowSteps]; arr[i] = { ...arr[i]!, desc: v }; setText({ ...text, flowSteps: arr }); }} className="mt-1 text-xs text-muted-foreground leading-relaxed" multiline />
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-semibold">{s.title}</div>
                      <div className="mt-1 text-xs text-muted-foreground leading-relaxed">{s.desc}</div>
                    </>
                  )}
                </div>
                {i < text.flowSteps.length - 1 && (
                  <ArrowRight className="hidden md:block absolute top-1/2 -right-2 -translate-y-1/2 w-4 h-4 text-primary/60 z-10" />
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* === 技术反制切入点 === */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <Card className="p-5 bg-card border-card-border">
          <SectionTitle icon={Wrench} title="作案工具链组合（TOP5）" hint="TOOL CHAIN" />
          <div className="space-y-2">
            {text.toolChain.map((row, i) => {
              const max = Math.max(...text.toolChain.map((r) => Number(r.count) || 0), 1);
              const pct = ((Number(row.count) || 0) / max) * 100;
              return (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <div className="w-5 h-5 rounded-full bg-primary/15 ring-1 ring-primary/40 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">{i + 1}</div>
                  <div className="flex-1 min-w-0">
                    {editMode ? (
                      <Editable
                        value={row.name}
                        onChange={(v) => { const arr = [...text.toolChain]; arr[i] = { ...arr[i]!, name: v }; setText({ ...text, toolChain: arr }); }}
                        className="text-xs"
                      />
                    ) : (
                      <div className="truncate">{row.name}</div>
                    )}
                    <div className="mt-1 h-1.5 rounded-full bg-muted/40 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: COLORS[i % COLORS.length] }} />
                    </div>
                  </div>
                  {editMode ? (
                    <Editable
                      value={row.count}
                      onChange={(v) => { const arr = [...text.toolChain]; arr[i] = { ...arr[i]!, count: v }; setText({ ...text, toolChain: arr }); }}
                      className="w-12 text-right tabular-nums font-bold"
                    />
                  ) : (
                    <div className="w-12 text-right tabular-nums font-bold">{row.count} 起</div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
        <Card className="p-5 bg-card border-card-border">
          <SectionTitle icon={Banknote} title="资金流出通道" hint="MONEY CHANNEL" />
          <div className="space-y-3">
            {text.moneyChannels.map((row, i) => {
              const max = Math.max(...text.moneyChannels.map((r) => Number(r.count) || 0), 1);
              const pct = ((Number(row.count) || 0) / max) * 100;
              return (
                <div key={i} className="flex items-center gap-3 text-xs">
                  {editMode ? (
                    <Editable
                      value={row.name}
                      onChange={(v) => { const arr = [...text.moneyChannels]; arr[i] = { ...arr[i]!, name: v }; setText({ ...text, moneyChannels: arr }); }}
                      className="w-24 text-sm font-medium"
                    />
                  ) : (
                    <div className="w-24 text-sm font-medium shrink-0">{row.name}</div>
                  )}
                  <div className="flex-1 h-3 rounded-full bg-muted/40 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: COLORS[i % COLORS.length] }} />
                  </div>
                  {editMode ? (
                    <Editable
                      value={row.count}
                      onChange={(v) => { const arr = [...text.moneyChannels]; arr[i] = { ...arr[i]!, count: v }; setText({ ...text, moneyChannels: arr }); }}
                      className="w-12 text-right tabular-nums font-bold"
                    />
                  ) : (
                    <div className="w-12 text-right tabular-nums font-bold">{row.count} 起</div>
                  )}
                </div>
              );
            })}
            <div className="pt-2 text-[11px] text-muted-foreground text-center">
              一笔可经过多通道 · 银行/支付为主要资金流出端
            </div>
          </div>
        </Card>
      </div>

      {/* === 五级拦截窗口 === */}
      <Card className="p-6 bg-card border-card-border mt-6">
        <SectionTitle icon={Radar} title="预警动态 · 五级拦截窗口" hint="INTERCEPTION WINDOW" />
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 relative">
          {text.interceptionSteps.map((s, i) => {
            const accents = ["from-indigo-500/20 ring-indigo-500/40 text-indigo-300", "from-cyan-500/20 ring-cyan-500/40 text-cyan-300", "from-amber-500/20 ring-amber-500/40 text-amber-300", "from-rose-500/20 ring-rose-500/40 text-rose-300", "from-emerald-500/20 ring-emerald-500/40 text-emerald-300"];
            return (
              <div key={i} className="relative">
                <div className={`p-4 rounded-lg bg-gradient-to-br ${accents[i % 5]} to-card ring-1 h-full`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-2xl font-bold opacity-70 tabular-nums">{String(i + 1).padStart(2, "0")}</div>
                    {s.rate && (editMode ? (
                      <Editable
                        value={s.rate}
                        onChange={(v) => { const arr = [...text.interceptionSteps]; arr[i] = { ...arr[i]!, rate: v }; setText({ ...text, interceptionSteps: arr }); }}
                        className="text-xs font-bold w-14 text-right"
                      />
                    ) : (
                      <div className="text-xs font-bold">{s.rate}</div>
                    ))}
                  </div>
                  {editMode ? (
                    <>
                      <Editable value={s.title} onChange={(v) => { const arr = [...text.interceptionSteps]; arr[i] = { ...arr[i]!, title: v }; setText({ ...text, interceptionSteps: arr }); }} className="text-sm font-semibold text-foreground" />
                      <Editable value={s.subtitle} onChange={(v) => { const arr = [...text.interceptionSteps]; arr[i] = { ...arr[i]!, subtitle: v }; setText({ ...text, interceptionSteps: arr }); }} className="mt-1 text-xs text-muted-foreground leading-relaxed" multiline />
                      <Editable value={s.rate} onChange={(v) => { const arr = [...text.interceptionSteps]; arr[i] = { ...arr[i]!, rate: v }; setText({ ...text, interceptionSteps: arr }); }} className="mt-1 text-[10px] text-muted-foreground" placeholder="拦截率（可空）" />
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-semibold text-foreground">{s.title}</div>
                      <div className="mt-1 text-xs text-muted-foreground leading-relaxed">{s.subtitle}</div>
                    </>
                  )}
                </div>
                {i < text.interceptionSteps.length - 1 && (
                  <ArrowRight className="hidden md:block absolute top-1/2 -right-2 -translate-y-1/2 w-4 h-4 text-primary/60 z-10" />
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* === TOP 高频作案手法 + 高风险案件 === */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <Card className="p-5 bg-card border-card-border">
          <SectionTitle icon={Flame} title="高频触发关键词 TOP10" hint="TOP PATTERNS" />
          <div className="space-y-2">
            {topPatterns.length === 0 && <div className="text-xs text-muted-foreground">暂无关键词触发记录</div>}
            {topPatterns.map((p, i) => {
              const max = topPatterns[0]?.count ?? 1;
              const pct = (p.count / max) * 100;
              return (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-5 text-[11px] text-muted-foreground tabular-nums">{i + 1}</div>
                  <div className="w-20 text-xs font-medium truncate">{p.keyword}</div>
                  <div className="flex-1 h-5 bg-muted/40 rounded-md overflow-hidden">
                    <div className="h-full rounded-md" style={{ width: `${pct}%`, background: COLORS[i % COLORS.length] }} />
                  </div>
                  <div className="w-10 text-right text-xs tabular-nums font-medium">{p.count}</div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card className="p-5 bg-card border-card-border">
          <SectionTitle icon={ShieldAlert} title="高风险案件 TOP10" hint="TOP RISK CASES" />
          <div className="space-y-1.5 max-h-80 overflow-y-auto">
            {data.topRiskCases.map((c) => (
              <div key={c.id} className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted/40 text-xs">
                <span className="w-9 text-muted-foreground tabular-nums">#{c.id}</span>
                {riskBadge(c.riskLevel ?? null)}
                <span className="w-12 truncate">{c.district}</span>
                <span className="flex-1 truncate text-foreground/80">{c.fraudTypeName ?? "—"}</span>
                <span className="tabular-nums font-medium text-amber-300">{c.amount ? `${toWan(c.amount)}万` : "—"}</span>
              </div>
            ))}
            {data.topRiskCases.length === 0 && <div className="text-xs text-muted-foreground">暂无数据</div>}
          </div>
        </Card>
      </div>

      {/* === 研判流程时间轴 === */}
      <Card className="p-6 bg-card border-card-border mt-6">
        <SectionTitle icon={Lightbulb} title="智能研判流程" hint="WORKFLOW TIMELINE" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {text.timelineSteps.map((s, i) => {
            const Icon = TIMELINE_ICONS[i] ?? ClipboardList;
            const grads = [
              "from-indigo-500/20 to-indigo-500/5 ring-indigo-500/40",
              "from-emerald-500/20 to-emerald-500/5 ring-emerald-500/40",
              "from-amber-500/20 to-amber-500/5 ring-amber-500/40",
              "from-rose-500/20 to-rose-500/5 ring-rose-500/40",
            ];
            const iconColors = ["text-indigo-400", "text-emerald-400", "text-amber-400", "text-rose-400"];
            return (
              <div key={i} className={`p-4 rounded-lg bg-gradient-to-br ${grads[i]} ring-1`}>
                <div className="flex items-center justify-between mb-2">
                  <div className="text-2xl font-bold tabular-nums opacity-30">0{i + 1}</div>
                  <Icon className={`w-5 h-5 ${iconColors[i]}`} />
                </div>
                {editMode ? (
                  <>
                    <Editable value={s.title} onChange={(v) => { const arr = [...text.timelineSteps]; arr[i] = { ...arr[i]!, title: v }; setText({ ...text, timelineSteps: arr }); }} className="text-sm font-semibold" />
                    <Editable value={s.desc} onChange={(v) => { const arr = [...text.timelineSteps]; arr[i] = { ...arr[i]!, desc: v }; setText({ ...text, timelineSteps: arr }); }} className="mt-1 text-xs text-muted-foreground leading-relaxed" multiline />
                  </>
                ) : (
                  <>
                    <div className="text-sm font-semibold">{s.title}</div>
                    <div className="mt-1 text-xs text-muted-foreground leading-relaxed">{s.desc}</div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* === 数据汇总表 === */}
      <Card className="p-5 bg-card border-card-border mt-6">
        <SectionTitle icon={Users} title="各县市区涉案情况汇总" hint="DISTRICT SUMMARY TABLE" />
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground text-[11px] uppercase tracking-wider">
              <tr className="border-b border-border">
                <th className="text-left py-2 px-3 font-medium">县市区</th>
                <th className="text-right py-2 px-3 font-medium">案件总数</th>
                <th className="text-right py-2 px-3 font-medium">诈骗</th>
                <th className="text-right py-2 px-3 font-medium">盗窃</th>
                <th className="text-right py-2 px-3 font-medium">涉案金额</th>
                <th className="text-right py-2 px-3 font-medium">高风险</th>
                <th className="text-right py-2 px-3 font-medium">待复核</th>
                <th className="text-right py-2 px-3 font-medium">高风险占比</th>
              </tr>
            </thead>
            <tbody>
              {districtTable.map((d, i) => (
                <tr key={i} className="border-b border-border/50 hover:bg-muted/30">
                  <td className="py-2 px-3 font-medium">{d.district}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{d.count}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{d.fraud}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{d.theft}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-amber-300 font-medium">{toWan(d.amount)}万</td>
                  <td className="py-2 px-3 text-right tabular-nums text-red-400 font-medium">{d.highRisk}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{d.needsReview}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{d.count ? `${Math.round((d.highRisk / d.count) * 100)}%` : "—"}</td>
                </tr>
              ))}
              {districtTable.length === 0 && (
                <tr><td colSpan={8} className="text-center py-6 text-muted-foreground">暂无数据</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* === 关键洞察彩色卡片 === */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
        {text.insightCards.map((c, i) => {
          const grads = [
            "from-indigo-500/15 to-card ring-indigo-500/40",
            "from-rose-500/15 to-card ring-rose-500/40",
            "from-amber-500/15 to-card ring-amber-500/40",
            "from-emerald-500/15 to-card ring-emerald-500/40",
          ];
          return (
            <Card key={i} className={`p-5 bg-gradient-to-br ${grads[i]} ring-1`}>
              <div className="text-3xl font-bold tabular-nums opacity-25 mb-2">0{i + 1}</div>
              {editMode ? (
                <>
                  <Editable value={c.title} onChange={(v) => { const arr = [...text.insightCards]; arr[i] = { ...arr[i]!, title: v }; setText({ ...text, insightCards: arr }); }} className="text-sm font-semibold" />
                  <Editable value={c.body} onChange={(v) => { const arr = [...text.insightCards]; arr[i] = { ...arr[i]!, body: v }; setText({ ...text, insightCards: arr }); }} className="mt-2 text-xs text-muted-foreground leading-relaxed" multiline />
                </>
              ) : (
                <>
                  <div className="text-sm font-semibold">{c.title}</div>
                  <div className="mt-2 text-xs text-muted-foreground leading-relaxed">{c.body}</div>
                </>
              )}
            </Card>
          );
        })}
      </div>

      {/* === 自有问题 + 下一步工作 === */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <Card className="p-6 bg-card border-card-border">
          <SectionTitle icon={AlertTriangle} title="自有问题" hint="CURRENT LIMITATIONS" />
          <div className="space-y-3">
            {text.problems.map((p, i) => (
              <div key={i} className="px-4 py-3 rounded-lg bg-amber-500/5 ring-1 ring-amber-500/20">
                {editMode ? (
                  <>
                    <Editable value={p.title} onChange={(v) => { const arr = [...text.problems]; arr[i] = { ...arr[i]!, title: v }; setText({ ...text, problems: arr }); }} className="text-sm font-semibold text-amber-300" />
                    <Editable value={p.desc} onChange={(v) => { const arr = [...text.problems]; arr[i] = { ...arr[i]!, desc: v }; setText({ ...text, problems: arr }); }} className="mt-1 text-xs text-muted-foreground leading-relaxed" multiline />
                  </>
                ) : (
                  <>
                    <div className="text-sm font-semibold text-amber-300">{p.title}</div>
                    <div className="mt-1 text-xs text-muted-foreground leading-relaxed">{p.desc}</div>
                  </>
                )}
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-6 bg-card border-card-border">
          <SectionTitle icon={ListChecks} title="下一步工作" hint="NEXT STEPS" />
          <div className="space-y-3">
            {text.nextSteps.map((s, i) => (
              <div key={i} className="px-4 py-3 rounded-lg bg-emerald-500/5 ring-1 ring-emerald-500/20 flex gap-3">
                <div className="w-7 h-7 shrink-0 rounded-md bg-emerald-500/15 ring-1 ring-emerald-500/40 flex items-center justify-center text-[11px] font-bold text-emerald-300">{i + 1}</div>
                <div className="flex-1 min-w-0">
                  {editMode ? (
                    <>
                      <Editable value={s.title} onChange={(v) => { const arr = [...text.nextSteps]; arr[i] = { ...arr[i]!, title: v }; setText({ ...text, nextSteps: arr }); }} className="text-sm font-semibold text-emerald-200" />
                      <Editable value={s.desc} onChange={(v) => { const arr = [...text.nextSteps]; arr[i] = { ...arr[i]!, desc: v }; setText({ ...text, nextSteps: arr }); }} className="mt-1 text-xs text-muted-foreground leading-relaxed" multiline />
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-semibold text-emerald-200">{s.title}</div>
                      <div className="mt-1 text-xs text-muted-foreground leading-relaxed">{s.desc}</div>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-6 mb-2 text-center text-[11px] text-muted-foreground tracking-wider">
        本报告由"警务智能研判工作台"自动生成 · 数据脱敏保留 · 截图或浏览器打印即可形成汇报材料
      </div>
    </div>
  );
}
