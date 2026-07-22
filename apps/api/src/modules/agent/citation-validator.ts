import { Injectable } from "@nestjs/common";
import type { AgentCitation, KnowledgeEvidence } from "@enterprise-qa/contracts";

const CITATION_PATTERN = /\[(E\d+)]/g;

export class InvalidCitationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidCitationError";
  }
}

@Injectable()
export class CitationValidator {
  validate(answer: string, evidence: readonly KnowledgeEvidence[]): AgentCitation[] {
    const evidenceById = new Map(evidence.map((item) => [item.evidenceId, item]));
    const referencedIds = [...answer.matchAll(CITATION_PATTERN)]
      .map((match) => match[1])
      .filter((evidenceId): evidenceId is string => Boolean(evidenceId));
    const uniqueIds = [...new Set(referencedIds)];

    for (const evidenceId of uniqueIds) {
      if (!evidenceById.has(evidenceId)) {
        throw new InvalidCitationError(`Answer references unknown evidence: ${evidenceId}`);
      }
    }

    if (evidence.length > 0 && uniqueIds.length === 0) {
      throw new InvalidCitationError("A grounded answer must cite at least one registered evidence item");
    }

    return uniqueIds.map((evidenceId) => {
      const item = evidenceById.get(evidenceId);
      if (!item) throw new InvalidCitationError(`Evidence disappeared during validation: ${evidenceId}`);
      return {
        documentId: item.documentId,
        evidenceId,
        sourceUrl: item.sourceUrl,
        title: item.title,
      };
    });
  }
}
