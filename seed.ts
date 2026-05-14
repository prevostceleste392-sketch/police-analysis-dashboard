import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import {
  db,
  fraudTypesTable,
  keywordRulesTable,
  theftTypesTable,
  districtsTable,
  settingsTable,
  casesTable,
  type KeywordRule,
  type TheftType,
} from "@workspace/db";

const SCORE_THRESHOLD = 5;
const FALLBACK = "qita";
const SPECIAL_CAUSES = [
  { kw: "合同诈骗", out: "hetongzhapian" },
  { kw: "非法为电信网络诈骗活动提供帮助", out: "bangxin" },
];

function evalRule(rule: KeywordRule, text: string): boolean {
  if (rule.isRegex) {
    try { return new RegExp(rule.pattern).test(text); } catch { return false; }
  }
  if (rule.pattern.includes("+")) {
    return rule.pattern.split("+").every((kw) => text.includes(kw));
  }
  return text.includes(rule.pattern);
}

function classifyFraud(desc: string, cause: string, rules: KeywordRule[]) {
  const ct = cause + desc;
  for (const sc of SPECIAL_CAUSES) if (cause.includes(sc.kw)) return { fraudTypeId: sc.out, score: 100, matched: [] as number[] };
  const scores = new Map<string, { total: number; matched: number[] }>();
  for (const r of rules) {
    if (!r.isActive) continue;
    if (evalRule(r, ct)) {
      const e = scores.get(r.fraudTypeId) ?? { total: 0, matched: [] };
      e.total += r.weight;
      e.matched.push(r.id);
      scores.set(r.fraudTypeId, e);
    }
  }
  let best = FALLBACK, bestScore = 0, bestMatched: number[] = [];
  for (const [id, v] of scores) if (v.total > bestScore) { best = id; bestScore = v.total; bestMatched = v.matched; }
  if (bestScore < SCORE_THRESHOLD) best = FALLBACK;
  return { fraudTypeId: best, score: bestScore, matched: bestMatched };
}

function classifyTheft(desc: string, cause: string, types: TheftType[]) {
  const t = cause + desc;
  let def: string | null = null;
  for (const ty of types) {
    if (ty.isDefault) def = ty.id;
    for (const k of ty.keywords) if (k && t.includes(k)) return ty.id;
    for (const r of ty.regexPatterns) {
      if (!r) continue;
      try { if (new RegExp(r).test(t)) return ty.id; } catch {}
    }
  }
  return def ?? types[0]?.id ?? "putong";
}

function isContact(desc: string, contact: string[], non: string[]): boolean {
  const c = contact.filter((k) => k && desc.includes(k)).length;
  const n = non.filter((k) => k && desc.includes(k)).length;
  if (n >= 2) return false;
  if (c >= 1 && n === 0) return true;
  return false;
}

function maskName(n: string): string {
  if (!n) return n;
  if (n.length === 2) return n[0] + "某";
  return n[0] + "某某";
}
function maskDesc(t: string): string {
  return t
    .replace(/(1[3-9]\d)\d{5}(\d{3})/g, "$1*****$2")
    .replace(/(\d{6})\d{8}(\w{4})/g, "$1********$2")
    .replace(/\d{15,19}/g, (m) => "*".repeat(m.length));
}

interface SeedShape {
  fraud_types: Array<{ id: string; name: string; category: string; sort_order: number; description: string;
    keywords: Array<{ pattern: string; weight: number; is_regex: boolean }>; }>;
  theft_types: Array<{ id: string; name: string; sort_order: number; is_default: boolean;
    keywords: string[]; regex_patterns: string[]; }>;
  contact_keywords: string[];
  non_contact_keywords: string[];
  districts: Array<{ name: string; sort_order: number; police_stations: string[] }>;
  sample_cases: Array<{ batch_id: string; case_name: string; district: string; victim_name: string;
    cause: string; description: string; amount: number; case_time: string; case_category: "fraud" | "theft"; }>;
}

async function main() {
  const file = path.resolve(__dirname, "..", "src", "seed-data.json");
  const data = JSON.parse(fs.readFileSync(file, "utf-8")) as SeedShape;

  console.log("Clearing existing data...");
  await db.delete(casesTable);
  await db.delete(keywordRulesTable);
  await db.delete(fraudTypesTable);
  await db.delete(theftTypesTable);
  await db.delete(districtsTable);
  await db.delete(settingsTable);

  console.log("Seeding fraud types...");
  await db.insert(fraudTypesTable).values([
    ...data.fraud_types.map((t) => ({ id: t.id, name: t.name, category: t.category, description: t.description, sortOrder: t.sort_order })),
    { id: "qita", name: "其他", category: "new", description: "未匹配规则", sortOrder: 99 },
    { id: "hetongzhapian", name: "合同诈骗", category: "traditional", description: "合同诈骗（特殊案由直接归类）", sortOrder: 50 },
    { id: "bangxin", name: "帮信", category: "exclude", description: "帮信（不计入新型案件统计）", sortOrder: 51 },
  ]);

  console.log("Seeding keyword rules...");
  for (const t of data.fraud_types) {
    if (t.keywords.length === 0) continue;
    await db.insert(keywordRulesTable).values(
      t.keywords.map((k) => ({ fraudTypeId: t.id, pattern: k.pattern, weight: k.weight, isRegex: k.is_regex })),
    );
  }

  console.log("Seeding theft types...");
  await db.insert(theftTypesTable).values(data.theft_types.map((t) => ({
    id: t.id, name: t.name, keywords: t.keywords, regexPatterns: t.regex_patterns,
    isDefault: t.is_default, sortOrder: t.sort_order,
  })));

  console.log("Seeding districts...");
  await db.insert(districtsTable).values(data.districts.map((d) => ({
    name: d.name, sortOrder: d.sort_order, policeStations: d.police_stations,
  })));

  console.log("Seeding settings...");
  await db.insert(settingsTable).values([
    { key: "contact_keywords", value: data.contact_keywords },
    { key: "non_contact_keywords", value: data.non_contact_keywords },
    { key: "thresholds", value: { high: 10, medium: 5 } },
  ]);

  console.log("Classifying sample cases...");
  const rules = await db.select().from(keywordRulesTable);
  const theftTypes = await db.select().from(theftTypesTable);
  for (const c of data.sample_cases) {
    const desc = maskDesc(c.description);
    const cause = c.cause;
    const victim = maskName(c.victim_name);
    let fraudTypeId: string | null = null;
    let theftTypeId: string | null = null;
    let rawScore: number | null = null;
    let matched: number[] = [];
    let isC: boolean | null = null;
    if (c.case_category === "fraud") {
      const r = classifyFraud(desc, cause, rules);
      fraudTypeId = r.fraudTypeId; rawScore = r.score; matched = r.matched;
      isC = isContact(desc, data.contact_keywords, data.non_contact_keywords);
    } else {
      theftTypeId = classifyTheft(desc, cause, theftTypes);
    }
    await db.insert(casesTable).values({
      batchId: c.batch_id, caseName: c.case_name, district: c.district, victimName: victim,
      cause, description: desc, amount: String(c.amount),
      fraudTypeId, isContact: isC, caseTime: new Date(c.case_time), caseCategory: c.case_category,
      theftTypeId, rawScore, matchedRules: matched,
    });
  }

  console.log("Seed complete!");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
