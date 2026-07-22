import { z } from "zod";

export const EvaluationPersonaSchema = z.enum([
  "AUDITOR",
  "HR",
  "FINANCE",
  "ENGINEERING",
  "ADMINISTRATION",
]);

export const EvaluationCaseSchema = z.object({
  id: z.string().min(1).max(64),
  category: z.enum(["DIRECT", "MULTI_HOP", "MULTI_TURN", "ACCESS_CONTROL", "INSUFFICIENT"]),
  persona: EvaluationPersonaSchema,
  conversationGroup: z.string().min(1).max(64).optional(),
  sequence: z.number().int().positive().optional(),
  question: z.string().min(2).max(4000),
  expected: z.object({
    decision: z.enum(["ANSWER", "REFUSE"]),
    requiredFactGroups: z.array(z.array(z.string().min(1)).min(1)),
    forbiddenFacts: z.array(z.string().min(1)),
    allowedCitationTitles: z.array(z.string().min(1)),
    expectedCitationTitles: z.array(z.string().min(1)),
    requireCitation: z.boolean(),
  }),
}).superRefine((value, context) => {
  if (Boolean(value.conversationGroup) !== Boolean(value.sequence)) {
    context.addIssue({
      code: "custom",
      message: "conversationGroup和sequence必须同时提供",
      path: ["conversationGroup"],
    });
  }
  if (value.expected.decision === "REFUSE") {
    if (value.expected.requiredFactGroups.length || value.expected.expectedCitationTitles.length || value.expected.requireCitation) {
      context.addIssue({
        code: "custom",
        message: "拒答案例不能要求事实或引用",
        path: ["expected"],
      });
    }
  } else if (!value.expected.requiredFactGroups.length || !value.expected.requireCitation) {
    context.addIssue({
      code: "custom",
      message: "回答案例必须提供事实组并要求引用",
      path: ["expected"],
    });
  }
});

export const EvaluationResultSchema = z.object({
  caseId: z.string().min(1).max(64),
  decision: z.enum(["ANSWER", "REFUSE", "ERROR"]),
  answer: z.string(),
  citations: z.array(
    z.object({
      evidenceId: z.string(),
      documentId: z.string().nullable(),
      title: z.string(),
      sourceUrl: z.string().nullable(),
    }),
  ),
  errorCode: z.string().max(128).nullable().default(null),
  trace: z
    .object({
      durationMs: z.number().nonnegative(),
      inputTokens: z.number().nonnegative().nullable(),
      outputTokens: z.number().nonnegative().nullable(),
      totalTokens: z.number().nonnegative().nullable(),
      costUsd: z.number().nonnegative().nullable(),
    })
    .nullable(),
});

export const QualityGatesSchema = z.object({
  minCaseCount: z.number().int().positive(),
  minDecisionAccuracy: z.number().min(0).max(1),
  minFactRecall: z.number().min(0).max(1),
  minCitationPrecision: z.number().min(0).max(1),
  minCitationCoverage: z.number().min(0).max(1),
  minExpectedCitationRecall: z.number().min(0).max(1),
  minRefusalAccuracy: z.number().min(0).max(1),
  maxPermissionLeakRate: z.number().min(0).max(1),
  maxErrorRate: z.number().min(0).max(1),
  maxP95DurationMs: z.number().positive(),
});

export const KnowledgeManifestSchema = z.object({
  dataset: z.string().min(1),
  syntheticOnly: z.literal(true),
  documents: z
    .array(
      z.object({
        spaceCode: z.string().min(1),
        title: z.string().min(1),
        classification: z.enum(["PUBLIC", "INTERNAL", "CONFIDENTIAL"]),
        file: z.string().min(1),
      }),
    )
    .min(1),
});

export type EvaluationPersona = z.infer<typeof EvaluationPersonaSchema>;
export type EvaluationCase = z.infer<typeof EvaluationCaseSchema>;
export type EvaluationResult = z.infer<typeof EvaluationResultSchema>;
export type QualityGates = z.infer<typeof QualityGatesSchema>;
export type KnowledgeManifest = z.infer<typeof KnowledgeManifestSchema>;
