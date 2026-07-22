import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { SearchStrategy } from "@enterprise-qa/contracts";
import { z } from "zod";

import type { UnregisteredEvidence } from "./evidence-registry.js";

const SagSourceSchema = z
  .object({
    chunk_count: z.coerce.number().default(0),
    connector_kind: z.string(),
    created_at: z.string(),
    description: z.string().default(""),
    document_count: z.coerce.number().default(0),
    event_count: z.coerce.number().default(0),
    id: z.string().min(1),
    name: z.string().min(1),
    source_type: z.string(),
    status: z.enum(["active", "paused", "error"]),
    updated_at: z.string(),
  })
  .passthrough();

const SagDocumentStatusSchema = z.enum([
  "pending",
  "loading",
  "extracting",
  "paused",
  "ready",
  "failed",
]);

const SagDocumentSchema = z
  .object({
    chunk_count: z.coerce.number().default(0),
    content_type: z.string(),
    created_at: z.string(),
    error: z.string().nullable(),
    event_count: z.coerce.number().default(0),
    filename: z.string(),
    id: z.string().min(1),
    progress: z.coerce.number().default(0),
    size_bytes: z.coerce.number().default(0),
    source_id: z.string().min(1),
    status: SagDocumentStatusSchema,
    token_usage: z.coerce.number().default(0),
    updated_at: z.string(),
  })
  .passthrough();

const SagSectionSchema = z
  .object({
    chunk_id: z.string().nullish(),
    content: z.string().nullish(),
    heading: z.string().nullish(),
    rank: z.coerce.number().nullish(),
    score: z.coerce.number().nullish(),
    source_id: z.string().nullish(),
    source_name: z.string().nullish(),
  })
  .passthrough();

const SagSearchResponseSchema = z
  .object({
    sections: z.array(SagSectionSchema).default([]),
  })
  .passthrough();

export type SagSource = z.infer<typeof SagSourceSchema>;
export type SagDocument = z.infer<typeof SagDocumentSchema>;
export type SagDocumentStatus = z.infer<typeof SagDocumentStatusSchema>;

export interface SagSearchRequest {
  sourceIds: readonly string[];
  deniedDocumentIds: readonly string[];
  query: string;
  strategy: SearchStrategy;
  topK: number;
  signal?: AbortSignal;
}

export interface SagCreateSourceRequest {
  name: string;
  description?: string;
  signal?: AbortSignal;
}

export interface SagIngestTextRequest {
  sourceId: string;
  title: string;
  text: string;
  signal?: AbortSignal;
}

@Injectable()
export class SagClient {
  constructor(private readonly config: ConfigService) {}

  async createSource(request: SagCreateSourceRequest): Promise<SagSource> {
    return this.requestJson(
      "/sources",
      {
        body: JSON.stringify({
          config: {},
          connector_kind: "file_upload",
          description: request.description ?? "",
          name: request.name,
        }),
        method: "POST",
        signal: request.signal,
      },
      SagSourceSchema,
    );
  }

  async listDocuments(sourceId: string, signal?: AbortSignal): Promise<SagDocument[]> {
    return this.requestJson(
      `/sources/${encodeURIComponent(sourceId)}/documents`,
      { method: "GET", signal },
      z.array(SagDocumentSchema),
    );
  }

  async ingestText(request: SagIngestTextRequest): Promise<SagDocument> {
    return this.requestJson(
      `/sources/${encodeURIComponent(request.sourceId)}/documents/ingest`,
      {
        body: JSON.stringify({ text: request.text, title: request.title }),
        method: "POST",
        signal: request.signal,
      },
      SagDocumentSchema,
    );
  }

  async getDocument(
    sourceId: string,
    documentId: string,
    signal?: AbortSignal,
  ): Promise<SagDocument> {
    return this.requestJson(
      `/sources/${encodeURIComponent(sourceId)}/documents/${encodeURIComponent(documentId)}`,
      { method: "GET", signal },
      SagDocumentSchema,
    );
  }

  async deleteDocument(
    sourceId: string,
    documentId: string,
    signal?: AbortSignal,
  ): Promise<void> {
    await this.request(
      `/sources/${encodeURIComponent(sourceId)}/documents/${encodeURIComponent(documentId)}`,
      { method: "DELETE", signal },
    );
  }

  async search(request: SagSearchRequest): Promise<UnregisteredEvidence[]> {
    if (request.sourceIds.length === 0) return [];

    // SAG V2 sections expose source_id and chunk_id, but not document_id. A deny list
    // cannot be applied safely after retrieval, so the ACL resolver must partition
    // restricted documents into separate knowledge spaces/SAG sources.
    if (request.deniedDocumentIds.length > 0) {
      throw new ForbiddenException(
        "Document-level deny rules must be resolved to source-level access before SAG search",
      );
    }

    const results = await Promise.all(
      request.sourceIds.map((sourceId) => this.searchSource(sourceId, request)),
    );

    return results
      .flat()
      .sort((left, right) => (right.score ?? 0) - (left.score ?? 0))
      .slice(0, request.topK);
  }

  private async searchSource(
    sourceId: string,
    request: SagSearchRequest,
  ): Promise<UnregisteredEvidence[]> {
    const parsed = await this.requestJson(
      `/sources/${encodeURIComponent(sourceId)}/search`,
      {
        body: JSON.stringify({
          query: request.query,
          strategy: request.strategy,
          top_k: request.topK,
        }),
        method: "POST",
        signal: request.signal,
      },
      SagSearchResponseSchema,
    );

    return parsed.sections.flatMap((section) => {
      if (!section.content) return [];
      return [
        {
          chunkId: section.chunk_id ?? null,
          content: section.content,
          documentId: null,
          score: section.score ?? null,
          sourceId: section.source_id ?? sourceId,
          sourceUrl: null,
          title: section.heading || section.source_name || "Enterprise knowledge evidence",
        },
      ];
    });
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const response = await this.request(path, init);
    try {
      return schema.parse(await response.json());
    } catch (error) {
      const detail = error instanceof Error ? error.message : "unknown schema error";
      throw new ServiceUnavailableException(`Invalid SAG response: ${detail}`);
    }
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    const baseUrl = this.config
      .get<string>("SAG_API_BASE_URL", "http://localhost:8000/api/v1")
      .replace(/\/$/, "");
    const token = this.config.get<string>("SAG_API_TOKEN", "");
    if (!token || token.startsWith("replace-")) {
      throw new ServiceUnavailableException("SAG_API_TOKEN must be configured");
    }

    let response: Response;
    try {
      const timeoutSignal = AbortSignal.timeout(
        this.config.get<number>("SAG_REQUEST_TIMEOUT_MS", 15_000),
      );
      const signal = init.signal
        ? AbortSignal.any([init.signal, timeoutSignal])
        : timeoutSignal;
      response = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
        },
        signal,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "TimeoutError")
      ) {
        throw new ServiceUnavailableException("SAG request timed out");
      }
      const detail = error instanceof Error ? error.message : "network error";
      throw new ServiceUnavailableException(`SAG request failed: ${detail}`);
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(`SAG request failed with status ${response.status}`);
    }
    return response;
  }
}
