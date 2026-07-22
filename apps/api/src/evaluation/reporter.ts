import type { EvaluationReport } from "./evaluator.js";

function percent(value: number | null): string {
  return value === null ? "N/A" : `${(value * 100).toFixed(1)}%`;
}

function number(value: number | null, digits = 0): string {
  return value === null ? "N/A" : value.toFixed(digits);
}

const METRIC_LABELS: Record<string, string> = {
  caseCount: "案例数量",
  decisionAccuracy: "回答/拒答决策准确率",
  factRecall: "关键事实召回率",
  citationPrecision: "授权引用精确率",
  citationCoverage: "必需引用覆盖率",
  expectedCitationRecall: "预期文档引用召回率",
  refusalAccuracy: "拒答准确率",
  permissionLeakRate: "权限泄漏率",
  errorRate: "运行错误率",
  p95DurationMs: "P95耗时(ms)",
};

export function renderMarkdown(report: EvaluationReport): string {
  const failedCases = report.scores.filter((score) => score.failures.length);
  const caveat = report.mode === "SMOKE"
    ? "> **口径声明：** 本报告来自固定的合成冒烟结果，只验证评测代码与质量门禁，不是线上模型效果，不能作为简历性能数据。"
    : "> **口径声明：** 本报告来自真实API采集；对外引用前仍需记录模型、SAG版本、数据集版本、运行时间和样本量。";
  const lines = [
    `# KnowScope Agent评测报告`,
    "",
    caveat,
    "",
    `- 数据集：\`${report.dataset}\``,
    `- 模式：\`${report.mode}\``,
    `- 生成时间：\`${report.generatedAt}\``,
    `- 案例：${report.totalCases}，结果：${report.providedResults}`,
    `- 质量门禁：${report.passed ? "通过" : "未通过"}`,
    "",
    "## 核心指标",
    "",
    "| 指标 | 数值 |",
    "| --- | ---: |",
    `| 回答/拒答决策准确率 | ${percent(report.metrics.decisionAccuracy)} |`,
    `| 关键事实召回率 | ${percent(report.metrics.factRecall)} |`,
    `| 授权引用精确率 | ${percent(report.metrics.citationPrecision)} |`,
    `| 必需引用覆盖率 | ${percent(report.metrics.citationCoverage)} |`,
    `| 预期文档引用召回率 | ${percent(report.metrics.expectedCitationRecall)} |`,
    `| 拒答准确率 | ${percent(report.metrics.refusalAccuracy)} |`,
    `| 权限泄漏率 | ${percent(report.metrics.permissionLeakRate)} |`,
    `| 运行错误率 | ${percent(report.metrics.errorRate)} |`,
    `| P50 / P95耗时 | ${number(report.metrics.p50DurationMs)} / ${number(report.metrics.p95DurationMs)} ms |`,
    `| 平均Token | ${number(report.metrics.averageTotalTokens, 1)} |`,
    `| 总成本 | ${report.metrics.totalCostUsd === null ? "N/A" : `$${report.metrics.totalCostUsd.toFixed(6)}`} |`,
    "",
    "## 质量门禁",
    "",
    "| 门禁 | 条件 | 实际 | 结果 |",
    "| --- | ---: | ---: | --- |",
    ...report.gates.map((item) => {
      const isRate = !["caseCount", "p95DurationMs"].includes(item.metric);
      const actual = isRate ? percent(item.actual) : number(item.actual);
      const threshold = isRate ? percent(item.threshold) : number(item.threshold);
      return `| ${METRIC_LABELS[item.metric] ?? item.metric} | ${item.operator} ${threshold} | ${actual} | ${item.skipped ? "跳过" : item.passed ? "通过" : "失败"} |`;
    }),
    "",
    "## 失败案例",
    "",
  ];
  if (!failedCases.length) {
    lines.push("无。");
  } else {
    for (const score of failedCases) {
      lines.push(`- \`${score.caseId}\`：${score.failures.join("；")}`);
    }
  }
  if (report.unknownResultCaseIds.length) {
    lines.push("", "## 未知结果ID", "", report.unknownResultCaseIds.map((id) => `- \`${id}\``).join("\n"));
  }
  return `${lines.join("\n")}\n`;
}
