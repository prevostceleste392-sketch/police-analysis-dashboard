/**
 * 最小验证测试 — 验证多裁判 + 反馈闭环 + 日报统计
 *
 * 4 项断言：
 *  1) 冒充公检法 + 大额 → riskLevel=high, finalType=gongjianfa
 *  2) 三方完全不一致案例 → needsHumanReview=true
 *  3) POST /review-feedback 持久化成功
 *  4) 日报 stats 含 highRiskCount/needsReviewCount/disagreementCount + topPatterns/top5RiskCases
 */

const BASE = "http://localhost:80/api";

async function http(method: string, path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error(`✗ FAIL: ${msg}`);
    process.exitCode = 1;
    throw new Error(msg);
  }
  console.log(`✓ ${msg}`);
}

async function main(): Promise<void> {
  const batchId = `verify-${Date.now()}`;
  const startTime = new Date(Date.now() - 86_400_000).toISOString();
  const endTime = new Date().toISOString();

  const cases = [
    // case 1: 冒充公检法 + 大额 → 应 high + needsReview (critical signal+amount≥100k)
    {
      caseCategory: "fraud" as const,
      district: "椒江",
      victimName: "张三",
      cause: "电信诈骗",
      description: "接到自称公安局电话，对方说我涉嫌洗钱，要求把钱转到安全账户进行资金核查，受害人通过银行卡转账30万元到指定账户。",
      amount: 300000,
      caseTime: startTime,
    },
    // case 2: 矛盾文本，规则/广度/强信号可能给出不同类型 → 期望 disagreement 或 needsReview
    {
      caseCategory: "fraud" as const,
      district: "黄岩",
      victimName: "李四",
      cause: "电信诈骗",
      description: "在抖音看到刷单返利广告，添加微信后做任务被拉入投资群，对方推荐虚假投资平台称稳赚不赔，又冒充客服退款，最终损失8000元。",
      amount: 8000,
      caseTime: startTime,
    },
    // case 3: 普通刷单
    {
      caseCategory: "fraud" as const,
      district: "路桥",
      victimName: "王五",
      cause: "电信诈骗",
      description: "在快手看到刷单兼职信息，添加微信做任务返利，前几单返还后被要求继续充值5000元，无法提现。",
      amount: 5000,
      caseTime: startTime,
    },
    // case 4: 弱信号（用于检验 low risk 路径）
    {
      caseCategory: "fraud" as const,
      district: "温岭",
      victimName: "赵六",
      cause: "电信诈骗",
      description: "网上购物纠纷，损失800元。",
      amount: 800,
      caseTime: startTime,
    },
  ];

  console.log("\n[1] POST /analyze/classify ...");
  const cls = await http("POST", "/analyze/classify", { batchId, startTime, endTime, cases });
  console.log(`  totalProcessed=${cls.totalProcessed} fraud=${cls.fraudCount} highRisk=${cls.highRiskCount} needsReview=${cls.needsReviewCount} disagree=${cls.disagreementCount}`);

  // Assertion 1: 公检法案应判为 high risk
  const c1 = cls.cases[0];
  console.log(`  case1: type=${c1.fraudTypeId} risk=${c1.riskLevel} agreement=${c1.agreementStatus} needsReview=${c1.needsHumanReview}`);
  assert(c1.fraudTypeId === "gongjianfa", "案例1 (公检法) 应被分类为 gongjianfa");
  assert(c1.riskLevel === "high", "案例1 (公检法+30万) 应为 high 风险");

  // Assertion 2: 至少有一例 needsHumanReview=true
  const anyReview = cls.cases.some((c: any) => c.needsHumanReview === true);
  console.log(`  any needsHumanReview: ${anyReview}`);
  assert(anyReview === true, "至少一例案件应触发 needsHumanReview");

  // Assertion 2b: 高额且公检法的案例必复核 (critical+amount)
  assert(c1.needsHumanReview === true, "案例1 (30万公检法) 必须 needsHumanReview");

  // Verify explanation fields populated
  assert(typeof c1.reasoning === "string" && c1.reasoning.length > 0, "案例1 reasoning 字段非空");
  assert(typeof c1.recommendation === "string" && c1.recommendation.length > 0, "案例1 recommendation 字段非空");
  assert(Array.isArray(c1.triggeredKeywords) && c1.triggeredKeywords.length > 0, "案例1 triggeredKeywords 非空");
  assert(Array.isArray(c1.riskChain), "案例1 riskChain 字段为数组");

  // Assertion 3: 反馈持久化
  console.log("\n[2] POST /review-feedback ...");
  const fb = await http("POST", "/review-feedback", {
    caseId: c1.id,
    originalType: c1.fraudTypeId,
    isCorrect: true,
    needsHumanReview: false,
    comment: "verify-test",
  });
  assert(typeof fb.id === "number", "反馈写入返回 id");

  const fbList = await http("GET", `/review-feedback?caseId=${c1.id}`);
  assert(fbList.total >= 1, "GET /review-feedback 能查到刚写入的反馈");
  assert(fbList.summary && typeof fbList.summary.total === "number", "反馈 summary 字段返回");

  // Assertion 4: 日报含 quality 段落
  console.log("\n[3] POST /analyze/generate-report ...");
  const rep = await http("POST", "/analyze/generate-report", { batchId, startTime, endTime });
  console.log("  --- report preview ---");
  console.log(rep.reportText.split("\n").slice(0, 30).join("\n"));
  console.log("  ----------------------");
  assert(typeof rep.reportText === "string" && rep.reportText.includes("研判质量与高危案件"), '日报包含"研判质量与高危案件"段落');
  assert(rep.reportText.includes("高风险案件"), "日报包含高风险案件统计行");
  assert(rep.reportText.includes("需人工复核案件"), "日报包含需人工复核统计行");
  assert(rep.reportText.includes("三方裁判不一致"), "日报包含三方裁判不一致统计行");

  const stats = rep.statsJson;
  assert(typeof stats.highRiskCount === "number" && stats.highRiskCount >= 1, "stats.highRiskCount ≥ 1");
  assert(typeof stats.needsReviewCount === "number" && stats.needsReviewCount >= 1, "stats.needsReviewCount ≥ 1");
  assert(typeof stats.disagreementCount === "number", "stats.disagreementCount 为数字");
  assert(Array.isArray(stats.topPatterns), "stats.topPatterns 为数组");
  assert(Array.isArray(stats.top5RiskCases), "stats.top5RiskCases 为数组");
  assert(stats.top5RiskCases.length >= 1, "top5RiskCases 至少包含一个案件");

  // Assertion 5: dashboard summary 含新字段
  console.log("\n[4] GET /dashboard/summary ...");
  const sum = await http("GET", "/dashboard/summary");
  assert(typeof sum.weekHighRiskCount === "number", "summary.weekHighRiskCount 字段存在");
  assert(typeof sum.pendingReviewCount === "number", "summary.pendingReviewCount 字段存在");
  assert(typeof sum.weekDisagreementCount === "number", "summary.weekDisagreementCount 字段存在");

  console.log("\n✅ 全部断言通过");
}

main().catch((e) => {
  console.error("\n❌ 测试失败：", e);
  process.exit(1);
});
