import { z } from "zod";

const EnvironmentSchema = z
  .object({
    API_HOST: z.string().min(1).default("127.0.0.1"),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    AGENT_RUN_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(300_000).default(60_000),
    DATABASE_URL: z
      .string()
      .startsWith("mysql://")
      .default("mysql://enterprise_qa:enterprise_qa_dev@localhost:3306/enterprise_qa"),
    LLM_API_KEY: z.string().default("replace-me"),
    LLM_MODEL: z.string().min(1).default("deepseek-v4-flash"),
    LLM_PROVIDER: z.string().min(1).default("deepseek"),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    OIDC_AUDIENCE: z.string().min(1).default("enterprise-qa-api"),
    OIDC_ISSUER: z
      .string()
      .url()
      .default("http://localhost:8080/realms/enterprise-qa"),
    SAG_API_BASE_URL: z.string().url().default("http://localhost:8000/api/v1"),
    SAG_API_TOKEN: z.string().default("replace-with-sag-jwt"),
    S3_ACCESS_KEY: z.string().min(1).default("enterprise_qa"),
    S3_BUCKET: z.string().min(3).default("enterprise-qa-documents"),
    S3_ENDPOINT: z.string().url().default("http://localhost:9000"),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_SECRET_KEY: z.string().min(1).default("enterprise_qa_dev"),
    KNOWLEDGE_SYNC_WORKER_ENABLED: z.enum(["true", "false"]).default("true"),
    KNOWLEDGE_SYNC_INTERVAL_MS: z.coerce.number().int().min(1000).max(60000).default(5000),
    HEALTHCHECK_TIMEOUT_MS: z.coerce.number().int().min(500).max(10_000).default(2_000),
    SAG_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(60_000).default(15_000),
    WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  })
  .passthrough()
  .superRefine((environment, context) => {
    if (environment.NODE_ENV !== "production") return;

    const insecureValues: Array<[keyof typeof environment, string]> = [
      ["LLM_API_KEY", environment.LLM_API_KEY],
      ["SAG_API_TOKEN", environment.SAG_API_TOKEN],
      ["S3_SECRET_KEY", environment.S3_SECRET_KEY],
    ];
    for (const [key, value] of insecureValues) {
      if (/^(replace-|replace-me$|enterprise_qa_dev$)/i.test(value)) {
        context.addIssue({
          code: "custom",
          message: `${String(key)} must not use a development placeholder in production`,
          path: [key],
        });
      }
    }
    if (environment.DATABASE_URL.includes("enterprise_qa_dev")) {
      context.addIssue({
        code: "custom",
        message: "DATABASE_URL must not use the development password in production",
        path: ["DATABASE_URL"],
      });
    }
    for (const key of ["OIDC_ISSUER", "WEB_ORIGIN"] as const) {
      if (!environment[key].startsWith("https://")) {
        context.addIssue({
          code: "custom",
          message: `${key} must use HTTPS in production`,
          path: [key],
        });
      }
    }
  });

export type Environment = z.infer<typeof EnvironmentSchema>;

export function validateEnvironment(raw: Record<string, unknown>): Environment {
  const parsed = EnvironmentSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
