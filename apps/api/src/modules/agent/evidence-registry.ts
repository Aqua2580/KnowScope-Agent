import type { KnowledgeEvidence } from "@enterprise-qa/contracts";

export type UnregisteredEvidence = Omit<KnowledgeEvidence, "evidenceId">;

export class EvidenceRegistry {
  readonly #byKey = new Map<string, KnowledgeEvidence>();

  register(items: readonly UnregisteredEvidence[]): KnowledgeEvidence[] {
    return items.map((item) => {
      const key = `${item.sourceId}:${item.documentId ?? ""}:${item.chunkId ?? ""}:${item.content}`;
      const existing = this.#byKey.get(key);
      if (existing) return existing;

      const evidence: KnowledgeEvidence = {
        ...item,
        evidenceId: `E${this.#byKey.size + 1}`,
      };
      this.#byKey.set(key, evidence);
      return evidence;
    });
  }

  all(): KnowledgeEvidence[] {
    return [...this.#byKey.values()];
  }
}
