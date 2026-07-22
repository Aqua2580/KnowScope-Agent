import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createPool, type Pool } from "mysql2/promise";

export type ReadinessState = "ok" | "not-configured" | "unavailable";

export interface ReadinessResult {
  checks: Record<string, ReadinessState>;
  ready: boolean;
}

export abstract class ReadinessProbe {
  abstract check(): Promise<ReadinessResult>;
}

@Injectable()
export class DependencyReadinessProbe extends ReadinessProbe implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(private readonly config: ConfigService) {
    super();
    this.pool = createPool({
      connectionLimit: 1,
      connectTimeout: this.timeoutMs,
      enableKeepAlive: true,
      uri: config.getOrThrow<string>("DATABASE_URL"),
    });
  }

  async check(): Promise<ReadinessResult> {
    const entries = await Promise.all([
      this.safeCheck("database", async () => {
        await this.pool.query("SELECT 1");
      }),
      this.safeCheck("oidc", async () => {
        const issuer = this.config.getOrThrow<string>("OIDC_ISSUER").replace(/\/$/, "");
        await this.requireOk(`${issuer}/.well-known/openid-configuration`);
      }),
      this.safeCheck("sag", async () => {
        const token = this.config.get<string>("SAG_API_TOKEN", "");
        if (!token || token.startsWith("replace-")) throw new NotConfiguredError();
        const baseUrl = this.config
          .getOrThrow<string>("SAG_API_BASE_URL")
          .replace(/\/$/, "");
        await this.requireOk(`${baseUrl}/system/ready`, {
          Authorization: `Bearer ${token}`,
        });
      }),
      this.safeCheck("objectStorage", async () => {
        const endpoint = this.config.getOrThrow<string>("S3_ENDPOINT").replace(/\/$/, "");
        await this.requireOk(`${endpoint}/minio/health/ready`);
      }),
      this.safeCheck("llmConfiguration", async () => {
        const apiKey = this.config.get<string>("LLM_API_KEY", "");
        const model = this.config.get<string>("LLM_MODEL", "");
        const provider = this.config.get<string>("LLM_PROVIDER", "");
        if (!apiKey || apiKey === "replace-me" || !model || !provider) {
          throw new NotConfiguredError();
        }
      }),
    ]);
    const checks = Object.fromEntries(entries);
    return { checks, ready: entries.every(([, state]) => state === "ok") };
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  private get timeoutMs(): number {
    return this.config.get<number>("HEALTHCHECK_TIMEOUT_MS", 2_000);
  }

  private async requireOk(url: string, headers?: Record<string, string>): Promise<void> {
    const response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error("dependency unavailable");
  }

  private async safeCheck(
    name: string,
    operation: () => Promise<void>,
  ): Promise<[string, ReadinessState]> {
    try {
      await operation();
      return [name, "ok"];
    } catch (error) {
      return [name, error instanceof NotConfiguredError ? "not-configured" : "unavailable"];
    }
  }
}

class NotConfiguredError extends Error {}
