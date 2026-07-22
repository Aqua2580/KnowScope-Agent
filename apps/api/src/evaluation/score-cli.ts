import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { evaluate } from "./evaluator.js";
import {
  EvaluationCaseSchema,
  EvaluationResultSchema,
  QualityGatesSchema,
} from "./evaluation.schemas.js";
import { readJsonLines } from "./jsonl.js";
import { renderMarkdown } from "./reporter.js";

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      cases: { type: "string" },
      dataset: { type: "string", default: "knowscope-synthetic-v1" },
      gates: { type: "string" },
      mode: { type: "string", default: "SMOKE" },
      out: { type: "string" },
      results: { type: "string" },
    },
    strict: true,
  });
  const evaluationRoot = path.resolve(process.cwd(), "../../evals");
  const casesPath = path.resolve(values.cases ?? path.join(evaluationRoot, "cases/synthetic-cases.jsonl"));
  const resultsPath = path.resolve(values.results ?? path.join(evaluationRoot, "results/smoke-results.jsonl"));
  const gatesPath = path.resolve(values.gates ?? path.join(evaluationRoot, "gates.json"));
  const outputBase = path.resolve(values.out ?? path.join(evaluationRoot, "reports/smoke-report"));
  const mode = values.mode?.toUpperCase();
  if (mode !== "SMOKE" && mode !== "LIVE") throw new Error("--mode只能是SMOKE或LIVE");

  const [cases, results, gatesRaw] = await Promise.all([
    readJsonLines(casesPath, EvaluationCaseSchema),
    readJsonLines(resultsPath, EvaluationResultSchema),
    readFile(gatesPath, "utf8"),
  ]);
  const gates = QualityGatesSchema.parse(JSON.parse(gatesRaw));
  const report = evaluate({
    cases,
    dataset: values.dataset ?? "knowscope-synthetic-v1",
    gates,
    mode,
    results,
  });
  await mkdir(path.dirname(outputBase), { recursive: true });
  await Promise.all([
    writeFile(`${outputBase}.json`, `${JSON.stringify(report, null, 2)}\n`, "utf8"),
    writeFile(`${outputBase}.md`, renderMarkdown(report), "utf8"),
  ]);
  process.stdout.write(
    `KnowScope评测完成：${report.totalCases}个案例，质量门禁${report.passed ? "通过" : "未通过"}\n` +
      `Markdown: ${outputBase}.md\nJSON: ${outputBase}.json\n`,
  );
  if (!report.passed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`评测失败：${message}\n`);
  process.exitCode = 1;
});
