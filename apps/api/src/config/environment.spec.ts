import { validateEnvironment } from "./environment.js";

describe("validateEnvironment", () => {
  it("accepts development defaults", () => {
    const environment = validateEnvironment({});

    expect(environment.API_HOST).toBe("127.0.0.1");
    expect(environment.AGENT_RUN_TIMEOUT_MS).toBe(60_000);
    expect(environment.SAG_REQUEST_TIMEOUT_MS).toBe(15_000);
  });

  it("rejects development secrets and HTTP identity endpoints in production", () => {
    expect(() => validateEnvironment({ NODE_ENV: "production" })).toThrow(
      /must not use a development placeholder|must use HTTPS/,
    );
  });

  it("accepts an explicit production configuration", () => {
    const environment = validateEnvironment({
      DATABASE_URL: "mysql://knowscope:strong-password@mysql:3306/knowscope",
      LLM_API_KEY: "live-model-key",
      NODE_ENV: "production",
      OIDC_ISSUER: "https://identity.example.com/realms/knowscope",
      S3_SECRET_KEY: "strong-object-storage-secret",
      SAG_API_TOKEN: "signed-service-token",
      WEB_ORIGIN: "https://knowledge.example.com",
    });

    expect(environment.NODE_ENV).toBe("production");
  });
});
