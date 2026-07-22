import { createHash } from "node:crypto";

const SENSITIVE_KEY = /authorization|cookie|password|secret|token|api[_-]?key/i;
const BEARER_VALUE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const API_KEY_VALUE = /\b(?:sk|key)-[A-Za-z0-9_-]{12,}\b/gi;

export function redactAuditValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactAuditValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [
        key,
        SENSITIVE_KEY.test(key) ? "[REDACTED]" : redactAuditValue(nested),
      ]),
    );
  }
  if (typeof value === "string") {
    return value.replace(BEARER_VALUE, "Bearer [REDACTED]").replace(API_KEY_VALUE, "[REDACTED]");
  }
  return value;
}

export function hashAuditText(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}
