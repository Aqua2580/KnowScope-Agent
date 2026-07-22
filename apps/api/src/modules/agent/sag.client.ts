import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { SearchStrategy } from "@enterprise-qa/contracts";
import { z } from "zod";

import type { UnregisteredEvidence } from "./evidence-registry.js";

const SagSectionSchema = z
  .object({
    chunk_id: z.string().nullish(),
    content: z.string().nullish(),
    document_id: z.string().nullish(),
    score: z.coerce.number().nullish(),
    source_id: z.string().nullish(),
    source_url: z.string().nullish(),
    text: z.string().nullish(),
    title: z.string().nullish(),
  })
  .passthrough();

const SagSearchResponseSchema = z
  .object({
    sections: z.array(SagSectionSchema).default([]),
  })
  .passthrough();

export interface SagSearchRequest {
  sourceIds: readonly string[];
  deniedDocumentIds: readonly string[];
  query: string;
  strategy: SearchStrategy;
  topK: number;
  signal?: AbortSignal;
}

@Injectable()
export class SagClient {
  constructor(private readonly config: ConfigService) {}

  async search(request: SagSearchRequest): Promise<UnregisteredEvidence[]> {
    if (request.sourceIds.length === 0) return [];

    const results = await Promise.all(
      request.sourceIds.map((sourceId) => this.searchSource(sourceId, request)),
    );

    return results
      .flat()
      .filter((item) => !item.documentId || !request.deniedDocumentIds.includes(item.documentId))
      .sort((left, right) => (right.score ?? 0) - (left.score ?? 0))
      .slice(0, request.topK);
  }

  private async searchSource(
    sourceId: string,
    request: SagSearchRequest,
  ): Promise<UnregisteredEvidence[]> {
    const baseUrl = this.config.get<string>("SAG_API_BASE_URL", "http://localhost:8000/api/v1");
    const token = this.config.get<string>("SAG_API_TOKEN", "");
    const response = await fetch(`${baseUrl}/sources/${encodeURIComponent(sourceId)}/search`, {
      body: JSON.stringify({
        query: request.query,
        strategy: request.strategy,
        top_k: request.topK,
      }),
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "Content-Type": "application/json",
      },
      method: "POST",
      signal: request.signal,
    });

    if (!response.ok) {
      throw new ServiceUnavailableException(`SAG search failed with status ${response.status}`);
    }

    const parsed = SagSearchResponseSchema.parse(await response.json());
    return parsed.sections.flatMap((section) => {
      const content = section.content ?? section.text;
      if (!content) return [];
      return [
        {
          chunkId: section.chunk_id ?? null,
          content,
          documentId: section.document_id ?? null,
          score: section.score ?? null,
          sourceId: section.source_id ?? sourceId,
          sourceUrl: section.source_url ?? null,
          title: section.title ?? "Untitled enterprise document",
        },
      ];
    });
  }
}
