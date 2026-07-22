import { z } from "zod";

const EnvironmentSchema = z
  .object({
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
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
    WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  })
  .passthrough();

export type Environment = z.infer<typeof EnvironmentSchema>;

export function validateEnvironment(raw: Record<string, unknown>): Environment {
  const parsed = EnvironmentSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
