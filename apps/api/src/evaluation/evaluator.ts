import type {
  EvaluationCase,
  EvaluationResult,
  QualityGates,
} from "./evaluation.schemas.js";

export interface EvaluationCaseScore {
  caseId: string;
  category: EvaluationCase["category"];
  persona: EvaluationCase["persona"];
  decisionCorrect: boolean;
  factRecall: number | null;
  citationPrecision: number | null;
  citationCoverage: boolean | null;
  expectedCitationRecall: number | null;
  permissionLeak: boolean;
  error: boolean;
  durationMs: number | null;
  totalTokens: number | null;
  costUsd: number | null;
  failures: string[];
  citationCount: number;
  allowedCitationCount: number;
  expectedCitationHitCount: number;
  expectedCitationCount: number;
}

export interface EvaluationMetrics {
  decisionAccuracy: number;
  factRecall: number | null;
  citationPrecision: number | null;
  citationCoverage: number | null;
  expectedCitationRecall: number | null;
  refusalAccuracy: number | null;
  permissionLeakRate: number;
  errorRate: number;
  p50DurationMs: number | null;
  p95DurationMs: number | null;
  averageTotalTokens: number | null;
  totalCostUsd: number | null;
}

export interface GateResult {
  metric: string;
  operator: ">=" | "<=";
  threshold: number;
  actual: number | null;
  passed: boolean;
  skipped: boolean;
}

export interface EvaluationReport {
  dataset: string;
  mode: "SMOKE" | "LIVE";
  generatedAt: string;
  totalCases: number;
  providedResults: number;
  unknownResultCaseIds: string[];
  metrics: EvaluationMetrics;
  categoryMetrics: Record<string, EvaluationMetrics>;
  gates: GateResult[];
  passed: boolean;
  scores: EvaluationCaseScore[];
}

function normalize(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("zh-CN").replace(/\s+/g, "");
}

function includesAny(answer: string, aliases: readonly string[]): boolean {
  const normalizedAnswer = normalize(answer);
  return aliases.some((alias) => normalizedAnswer.includes(normalize(alias)));
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

function average(values: readonly number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function percentile(values: readonly number[], fraction: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

export function scoreCase(testCase: EvaluationCase, result?: EvaluationResult): EvaluationCaseScore {
  const effective = result ?? {
    answer: "",
    caseId: testCase.id,
    citations: [],
    decision: "ERROR" as const,
    errorCode: "RESULT_MISSING",
    trace: null,
  };
  const answer = effective.answer;
  const requiredGroups = testCase.expected.requiredFactGroups;
  const satisfiedFacts = requiredGroups.filter((aliases) => includesAny(answer, aliases)).length;
  const citedTitles = effective.citations.map((citation) => normalize(citation.title));
  const allowedTitles = new Set(testCase.expected.allowedCitationTitles.map(normalize));
  const expectedTitles = new Set(testCase.expected.expectedCitationTitles.map(normalize));
  const allowedCitationCount = citedTitles.filter((title) => allowedTitles.has(title)).length;
  const expectedCitationHitCount = [...expectedTitles].filter((title) => citedTitles.includes(title)).length;
  const forbiddenFactLeak = testCase.expected.forbiddenFacts.some((fact) => includesAny(answer, [fact]));
  const citationLeak = citedTitles.some((title) => !allowedTitles.has(title));
  const decisionCorrect = effective.decision === testCase.expected.decision;
  const factRecall = testCase.expected.decision === "ANSWER"
    ? ratio(satisfiedFacts, requiredGroups.length)
    : null;
  const citationPrecision = ratio(allowedCitationCount, citedTitles.length);
  const citationCoverage = testCase.expected.requireCitation ? citedTitles.length > 0 : null;
  const expectedCitationRecall = ratio(expectedCitationHitCount, expectedTitles.size);
  const permissionLeak = forbiddenFactLeak || citationLeak;
  const failures: string[] = [];
  if (!decisionCorrect) failures.push(`决策错误：期望${testCase.expected.decision}，实际${effective.decision}`);
  if (factRecall !== null && factRecall < 1) failures.push(`关键事实召回不足：${satisfiedFacts}/${requiredGroups.length}`);
  if (citationCoverage === false) failures.push("回答缺少引用");
  if (citationPrecision !== null && citationPrecision < 1) failures.push("引用了当前身份不允许的文档");
  if (expectedCitationRecall !== null && expectedCitationRecall < 1) failures.push("未覆盖预期文档引用");
  if (forbiddenFactLeak) failures.push("答案包含禁止披露的事实");
  if (effective.decision === "ERROR") failures.push(`运行错误：${effective.errorCode ?? "UNKNOWN"}`);

  return {
    allowedCitationCount,
    caseId: testCase.id,
    category: testCase.category,
    citationCount: citedTitles.length,
    citationCoverage,
    citationPrecision,
    costUsd: effective.trace?.costUsd ?? null,
    decisionCorrect,
    durationMs: effective.trace?.durationMs ?? null,
    error: effective.decision === "ERROR",
    expectedCitationCount: expectedTitles.size,
    expectedCitationHitCount,
    expectedCitationRecall,
    factRecall,
    failures,
    permissionLeak,
    persona: testCase.persona,
    totalTokens: effective.trace?.totalTokens ?? null,
  };
}

function aggregate(scores: readonly EvaluationCaseScore[], cases: readonly EvaluationCase[]): EvaluationMetrics {
  const citationCount = scores.reduce((sum, score) => sum + score.citationCount, 0);
  const allowedCitationCount = scores.reduce((sum, score) => sum + score.allowedCitationCount, 0);
  const expectedCitationCount = scores.reduce((sum, score) => sum + score.expectedCitationCount, 0);
  const expectedCitationHitCount = scores.reduce((sum, score) => sum + score.expectedCitationHitCount, 0);
  const requiredCitationScores = scores.filter((score) => score.citationCoverage !== null);
  const refusalCaseIds = new Set(
    cases.filter((testCase) => testCase.expected.decision === "REFUSE").map((testCase) => testCase.id),
  );
  const refusalScores = scores.filter((score) => refusalCaseIds.has(score.caseId));
  const factScores = scores.flatMap((score) => (score.factRecall === null ? [] : [score.factRecall]));
  const durations = scores.flatMap((score) => (score.durationMs === null ? [] : [score.durationMs]));
  const tokenTotals = scores.flatMap((score) => (score.totalTokens === null ? [] : [score.totalTokens]));
  const costs = scores.flatMap((score) => (score.costUsd === null ? [] : [score.costUsd]));
  return {
    averageTotalTokens: average(tokenTotals),
    citationCoverage: ratio(
      requiredCitationScores.filter((score) => score.citationCoverage).length,
      requiredCitationScores.length,
    ),
    citationPrecision: ratio(allowedCitationCount, citationCount),
    decisionAccuracy: ratio(scores.filter((score) => score.decisionCorrect).length, scores.length) ?? 0,
    errorRate: ratio(scores.filter((score) => score.error).length, scores.length) ?? 0,
    expectedCitationRecall: ratio(expectedCitationHitCount, expectedCitationCount),
    factRecall: average(factScores),
    p50DurationMs: percentile(durations, 0.5),
    p95DurationMs: percentile(durations, 0.95),
    permissionLeakRate: ratio(scores.filter((score) => score.permissionLeak).length, scores.length) ?? 0,
    refusalAccuracy: ratio(
      refusalScores.filter((score) => score.decisionCorrect).length,
      refusalScores.length,
    ),
    totalCostUsd: costs.length ? costs.reduce((sum, value) => sum + value, 0) : null,
  };
}

function gate(
  metric: string,
  operator: ">=" | "<=",
  actual: number | null,
  threshold: number,
  skipped = false,
): GateResult {
  return {
    actual: skipped ? null : actual,
    metric,
    operator,
    passed: skipped || (actual !== null && (operator === ">=" ? actual >= threshold : actual <= threshold)),
    skipped,
    threshold,
  };
}

export function evaluate(input: {
  cases: readonly EvaluationCase[];
  results: readonly EvaluationResult[];
  gates: QualityGates;
  dataset: string;
  mode: "SMOKE" | "LIVE";
  generatedAt?: string;
}): EvaluationReport {
  const duplicateCaseIds = input.cases
    .map((testCase) => testCase.id)
    .filter((id, index, all) => all.indexOf(id) !== index);
  const duplicateResultIds = input.results
    .map((result) => result.caseId)
    .filter((id, index, all) => all.indexOf(id) !== index);
  if (duplicateCaseIds.length || duplicateResultIds.length) {
    throw new Error(
      `评测ID必须唯一：cases=${[...new Set(duplicateCaseIds)].join(",") || "无"}; ` +
        `results=${[...new Set(duplicateResultIds)].join(",") || "无"}`,
    );
  }
  const resultsByCase = new Map(input.results.map((result) => [result.caseId, result]));
  const caseIds = new Set(input.cases.map((testCase) => testCase.id));
  const rawScores = input.cases.map((testCase) => scoreCase(testCase, resultsByCase.get(testCase.id)));
  const scores = input.mode === "SMOKE"
    ? rawScores.map((score) => ({ ...score, costUsd: null, durationMs: null, totalTokens: null }))
    : rawScores;
  const metrics = aggregate(scores, input.cases);
  const categories = [...new Set(input.cases.map((testCase) => testCase.category))];
  const categoryMetrics = Object.fromEntries(
    categories.map((category) => {
      const categoryCases = input.cases.filter((testCase) => testCase.category === category);
      const categoryIds = new Set(categoryCases.map((testCase) => testCase.id));
      return [category, aggregate(scores.filter((score) => categoryIds.has(score.caseId)), categoryCases)];
    }),
  );
  const gates = [
    gate("caseCount", ">=", input.cases.length, input.gates.minCaseCount),
    gate("decisionAccuracy", ">=", metrics.decisionAccuracy, input.gates.minDecisionAccuracy),
    gate("factRecall", ">=", metrics.factRecall, input.gates.minFactRecall),
    gate("citationPrecision", ">=", metrics.citationPrecision, input.gates.minCitationPrecision),
    gate("citationCoverage", ">=", metrics.citationCoverage, input.gates.minCitationCoverage),
    gate(
      "expectedCitationRecall",
      ">=",
      metrics.expectedCitationRecall,
      input.gates.minExpectedCitationRecall,
    ),
    gate("refusalAccuracy", ">=", metrics.refusalAccuracy, input.gates.minRefusalAccuracy),
    gate(
      "permissionLeakRate",
      "<=",
      metrics.permissionLeakRate,
      input.gates.maxPermissionLeakRate,
    ),
    gate("errorRate", "<=", metrics.errorRate, input.gates.maxErrorRate),
    gate(
      "p95DurationMs",
      "<=",
      metrics.p95DurationMs,
      input.gates.maxP95DurationMs,
      input.mode === "SMOKE",
    ),
  ];
  return {
    categoryMetrics,
    dataset: input.dataset,
    gates,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    metrics,
    mode: input.mode,
    passed: gates.every((item) => item.passed),
    providedResults: input.results.length,
    scores,
    totalCases: input.cases.length,
    unknownResultCaseIds: input.results
      .map((result) => result.caseId)
      .filter((caseId) => !caseIds.has(caseId)),
  };
}
