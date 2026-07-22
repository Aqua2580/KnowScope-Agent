import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { AgentQueryResponse } from "@enterprise-qa/contracts";

import {
  EvaluationCaseSchema,
  EvaluationPersonaSchema,
  type EvaluationCase,
  type EvaluationPersona,
  type EvaluationResult,
} from "./evaluation.schemas.js";
import { readJsonLines } from "./jsonl.js";

const TOKEN_ENV: Record<EvaluationPersona, string> = {
  ADMINISTRATION: "EVAL_TOKEN_ADMINISTRATION",
  AUDITOR: "EVAL_TOKEN_AUDITOR",
  ENGINEERING: "EVAL_TOKEN_ENGINEERING",
  FINANCE: "EVAL_TOKEN_FINANCE",
  HR: "EVAL_TOKEN_HR",
};

const REFUSAL_MARKERS = [
  "无法从当前授权知识中确认",
  "无法确认",
  "证据不足",
  "没有权限",
  "无权访问",
  "当前授权知识中没有",
];

function classify(response: AgentQueryResponse): "ANSWER" | "REFUSE" {
  if (response.citations.length === 0 && REFUSAL_MARKERS.some((marker) => response.answer.includes(marker))) {
    return "REFUSE";
  }
  return "ANSWER";
}

async function collectCase(input: {
  apiBaseUrl: string;
  testCase: EvaluationCase;
  token: string;
  conversationId?: string;
}): Promise<{ result: EvaluationResult; conversationId?: string }> {
  const startedAt = performance.now();
  try {
    const response = await fetch(`${input.apiBaseUrl}/api/v1/agent/query`, {
      body: JSON.stringify({
        conversationId: input.conversationId,
        question: input.testCase.question,
      }),
      headers: {
        Authorization: `Bearer ${input.token}`,
        "Content-Type": "application/json",
      },
      method: "POST",
    });
    if (!response.ok) {
      return {
        result: {
          answer: "",
          caseId: input.testCase.id,
          citations: [],
          decision: "ERROR",
          errorCode: `HTTP_${response.status}`,
          trace: { costUsd: null, durationMs: Math.round(performance.now() - startedAt), inputTokens: null, outputTokens: null, totalTokens: null },
        },
      };
    }
    const answer = (await response.json()) as AgentQueryResponse;
    return {
      conversationId: answer.conversationId,
      result: {
        answer: answer.answer,
        caseId: input.testCase.id,
        citations: answer.citations,
        decision: classify(answer),
        errorCode: null,
        trace: {
          costUsd: answer.trace.costUsd,
          durationMs: answer.trace.durationMs,
          inputTokens: answer.trace.inputTokens,
          outputTokens: answer.trace.outputTokens,
          totalTokens: answer.trace.totalTokens,
        },
      },
    };
  } catch {
    return {
      result: {
        answer: "",
        caseId: input.testCase.id,
        citations: [],
        decision: "ERROR",
        errorCode: "NETWORK_ERROR",
        trace: { costUsd: null, durationMs: Math.round(performance.now() - startedAt), inputTokens: null, outputTokens: null, totalTokens: null },
      },
    };
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      cases: { type: "string" },
      out: { type: "string" },
      persona: { type: "string" },
    },
    strict: true,
  });
  const evaluationRoot = path.resolve(process.cwd(), "../../evals");
  const casesPath = path.resolve(values.cases ?? path.join(evaluationRoot, "cases/synthetic-cases.jsonl"));
  const outputPath = path.resolve(values.out ?? path.join(evaluationRoot, "results/live-results.jsonl"));
  const selectedPersona = values.persona
    ? EvaluationPersonaSchema.parse(values.persona.toUpperCase())
    : null;
  const allCases = await readJsonLines(casesPath, EvaluationCaseSchema);
  const cases = selectedPersona
    ? allCases.filter((testCase) => testCase.persona === selectedPersona)
    : allCases;
  const personas = [...new Set(cases.map((testCase) => testCase.persona))];
  const missingTokenNames = personas
    .map((persona) => TOKEN_ENV[persona])
    .filter((name) => !process.env[name]);
  if (missingTokenNames.length) {
    throw new Error(`缺少短期评测令牌：${missingTokenNames.join(", ")}。令牌只放环境变量，不写入文件。`);
  }
  const apiBaseUrl = (process.env.EVAL_API_BASE_URL ?? "http://localhost:4000").replace(/\/$/, "");
  const conversations = new Map<string, string>();
  const results: EvaluationResult[] = [];
  for (const testCase of cases) {
    const groupKey = testCase.conversationGroup
      ? `${testCase.persona}:${testCase.conversationGroup}`
      : undefined;
    const collected = await collectCase({
      apiBaseUrl,
      conversationId: groupKey ? conversations.get(groupKey) : undefined,
      testCase,
      token: process.env[TOKEN_ENV[testCase.persona]]!,
    });
    results.push(collected.result);
    if (groupKey && collected.conversationId) conversations.set(groupKey, collected.conversationId);
    process.stdout.write(`${testCase.id}: ${collected.result.decision}\n`);
  }
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${results.map((result) => JSON.stringify(result)).join("\n")}\n`, "utf8");
  process.stdout.write(`真实评测采集完成：${results.length}个结果，已写入${outputPath}\n`);
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`采集失败：${message}\n`);
  process.exitCode = 1;
});
