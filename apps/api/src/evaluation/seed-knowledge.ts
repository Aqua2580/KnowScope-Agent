import { readFile } from "node:fs/promises";
import path from "node:path";
import type {
  KnowledgeAdminOverview,
  KnowledgeDocumentSummary,
  KnowledgeSpaceSummary,
} from "@enterprise-qa/contracts";

import { KnowledgeManifestSchema, type KnowledgeManifest } from "./evaluation.schemas.js";

interface ApiContext {
  apiBaseUrl: string;
  token: string;
}

async function api<T>(context: ApiContext, pathname: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${context.apiBaseUrl}/api/v1${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${context.token}`,
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${pathname}失败：HTTP_${response.status}`);
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

async function ensureProvisioned(
  context: ApiContext,
  spaces: Map<string, KnowledgeSpaceSummary>,
  manifest: KnowledgeManifest,
): Promise<void> {
  for (const code of new Set(manifest.documents.map((document) => document.spaceCode))) {
    const space = spaces.get(code);
    if (!space) throw new Error(`演示企业缺少知识空间：${code}`);
    if (space.sagProvisioned) continue;
    await api(context, `/admin/knowledge/spaces/${encodeURIComponent(space.id)}/provision`, {
      method: "POST",
    });
    process.stdout.write(`${code}: SAG Source已配置\n`);
  }
}

async function uploadOrRetry(input: {
  context: ApiContext;
  knowledgeRoot: string;
  manifest: KnowledgeManifest;
  spaces: Map<string, KnowledgeSpaceSummary>;
}): Promise<void> {
  for (const document of input.manifest.documents) {
    const space = input.spaces.get(document.spaceCode)!;
    const existing = await api<KnowledgeDocumentSummary[]>(
      input.context,
      `/admin/knowledge/spaces/${encodeURIComponent(space.id)}/documents`,
    );
    const matched = existing.find((item) => item.title === document.title);
    if (matched?.status === "FAILED") {
      await api(input.context, `/admin/knowledge/documents/${encodeURIComponent(matched.id)}/retry`, {
        method: "POST",
      });
      process.stdout.write(`${document.title}: 已重试\n`);
      continue;
    }
    if (matched) {
      process.stdout.write(`${document.title}: 已存在(${matched.status})，跳过上传\n`);
      continue;
    }
    const content = await readFile(path.resolve(input.knowledgeRoot, document.file));
    const form = new FormData();
    form.set("title", document.title);
    form.set("classification", document.classification);
    form.set(
      "file",
      new Blob([new Uint8Array(content)], { type: "text/markdown;charset=utf-8" }),
      path.basename(document.file),
    );
    await api(input.context, `/admin/knowledge/spaces/${encodeURIComponent(space.id)}/documents`, {
      body: form,
      method: "POST",
    });
    process.stdout.write(`${document.title}: 已上传\n`);
  }
}

async function waitUntilReady(input: {
  context: ApiContext;
  manifest: KnowledgeManifest;
  spaces: Map<string, KnowledgeSpaceSummary>;
  timeoutMs: number;
}): Promise<void> {
  const deadline = Date.now() + input.timeoutMs;
  while (Date.now() < deadline) {
    let pending = 0;
    for (const document of input.manifest.documents) {
      const space = input.spaces.get(document.spaceCode)!;
      const documents = await api<KnowledgeDocumentSummary[]>(
        input.context,
        `/admin/knowledge/spaces/${encodeURIComponent(space.id)}/documents`,
      );
      const matched = documents.find((item) => item.title === document.title);
      if (!matched) throw new Error(`上传后未找到文档：${document.title}`);
      if (matched.status === "FAILED") throw new Error(`文档索引失败：${document.title}`);
      if (matched.status !== "READY") pending += 1;
    }
    if (!pending) return;
    process.stdout.write(`仍有${pending}个文档在索引，3秒后重试\n`);
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error(`等待文档READY超时（${input.timeoutMs}ms）`);
}

async function main(): Promise<void> {
  const token = process.env.EVAL_ADMIN_TOKEN;
  if (!token) throw new Error("缺少EVAL_ADMIN_TOKEN。请只把短期知识管理员令牌放入环境变量。");
  const apiBaseUrl = (process.env.EVAL_API_BASE_URL ?? "http://localhost:4000").replace(/\/$/, "");
  const parsedTimeout = Number(process.env.EVAL_INDEX_TIMEOUT_MS ?? 180000);
  const timeoutMs = Number.isFinite(parsedTimeout)
    ? Math.max(10000, Math.min(600000, parsedTimeout))
    : 180000;
  const evaluationRoot = path.resolve(process.cwd(), "../../evals");
  const knowledgeRoot = path.join(evaluationRoot, "knowledge");
  const manifest = KnowledgeManifestSchema.parse(
    JSON.parse(await readFile(path.join(knowledgeRoot, "manifest.json"), "utf8")),
  );
  const context = { apiBaseUrl, token };
  const overview = await api<KnowledgeAdminOverview>(context, "/admin/knowledge/overview");
  const spaces = new Map(overview.spaces.map((space) => [space.code, space]));
  await ensureProvisioned(context, spaces, manifest);
  const refreshed = await api<KnowledgeAdminOverview>(context, "/admin/knowledge/overview");
  const refreshedSpaces = new Map(refreshed.spaces.map((space) => [space.code, space]));
  await uploadOrRetry({ context, knowledgeRoot, manifest, spaces: refreshedSpaces });
  await waitUntilReady({ context, manifest, spaces: refreshedSpaces, timeoutMs });
  process.stdout.write(`合成知识已就绪：${manifest.documents.length}个文档\n`);
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`合成知识导入失败：${message}\n`);
  process.exitCode = 1;
});
