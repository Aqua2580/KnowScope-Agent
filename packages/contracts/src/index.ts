export type SearchStrategy = "vector" | "multi";

export interface AuthorizationScope {
  organizationId: string;
  userId: string;
  allowedSpaceIds: readonly string[];
  allowedSourceIds: readonly string[];
  deniedDocumentIds: readonly string[];
  aclVersion: number;
}

export interface KnowledgeEvidence {
  evidenceId: string;
  sourceId: string;
  documentId: string | null;
  chunkId: string | null;
  title: string;
  content: string;
  score: number | null;
  sourceUrl: string | null;
}

export interface AgentQueryRequest {
  conversationId?: string;
  question: string;
}

export interface AgentCitation {
  evidenceId: string;
  documentId: string | null;
  title: string;
  sourceUrl: string | null;
}

export interface AgentTraceSummary {
  traceId: string;
  modelProvider: string;
  modelId: string;
  retrievalCount: number;
  toolCallCount: number;
  durationMs: number;
}

export interface AgentQueryResponse {
  conversationId: string;
  answer: string;
  citations: AgentCitation[];
  trace: AgentTraceSummary;
}
