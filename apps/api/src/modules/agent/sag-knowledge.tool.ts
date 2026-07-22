import { defineTool } from "@earendil-works/pi-coding-agent";
import type { AuthorizationScope, SearchStrategy } from "@enterprise-qa/contracts";
import { Type } from "typebox";

import { EvidenceRegistry } from "./evidence-registry.js";
import type { SagClient } from "./sag.client.js";

export function createSagKnowledgeTool(
  sagClient: SagClient,
  scope: AuthorizationScope,
  registry: EvidenceRegistry,
) {
  return defineTool({
    name: "search_knowledge",
    label: "Search authorized enterprise knowledge",
    description:
      "Search only the enterprise knowledge sources already authorized for the current employee. Use vector for direct questions and multi for cross-document questions.",
    parameters: Type.Object({
      query: Type.String({ minLength: 2 }),
      strategy: Type.Optional(Type.Union([Type.Literal("vector"), Type.Literal("multi")])),
      topK: Type.Optional(Type.Integer({ maximum: 12, minimum: 1 })),
    }),
    execute: async (_toolCallId, parameters, signal) => {
      const items = await sagClient.search({
        deniedDocumentIds: scope.deniedDocumentIds,
        query: parameters.query,
        signal,
        sourceIds: scope.allowedSourceIds,
        strategy: (parameters.strategy ?? "vector") as SearchStrategy,
        topK: parameters.topK ?? 6,
      });
      const registered = registry.register(items);
      return {
        content: [
          {
            text:
              registered.length === 0
                ? "No authorized evidence was found. Do not answer from general model knowledge."
                : JSON.stringify(
                    registered.map(({ evidenceId, title, content, documentId, sourceId }) => ({
                      content,
                      documentId,
                      evidenceId,
                      sourceId,
                      title,
                    })),
                  ),
            type: "text" as const,
          },
        ],
        details: {
          aclVersion: scope.aclVersion,
          evidenceIds: registered.map((item) => item.evidenceId),
        },
      };
    },
  });
}
