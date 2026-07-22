import { hashAuditText, redactAuditValue } from "./audit-redactor.js";

describe("audit redaction", () => {
  it("redacts credential-like keys and values recursively", () => {
    expect(
      redactAuditValue({
        authorization: "Bearer very-secret-token",
        nested: {
          apiKey: "sk-this-should-never-be-logged",
          note: "Authorization was Bearer abc.def.ghi",
        },
      }),
    ).toEqual({
      authorization: "[REDACTED]",
      nested: {
        apiKey: "[REDACTED]",
        note: "Authorization was Bearer [REDACTED]",
      },
    });
  });

  it("creates a stable hash without storing the original question", () => {
    const value = hashAuditText("公司的差旅标准是什么？");
    expect(value).toHaveLength(64);
    expect(value).toBe(hashAuditText("公司的差旅标准是什么？"));
    expect(value).not.toContain("差旅");
  });
});
