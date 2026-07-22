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
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  cacheReadTokens: number | null;
  costUsd: number | null;
}

export interface AgentQueryResponse {
  conversationId: string;
  userMessageId: string;
  assistantMessageId: string;
  answer: string;
  citations: AgentCitation[];
  trace: AgentTraceSummary;
}

export type AgentStreamStage = "authorizing" | "planning" | "retrieving" | "generating";

export type AgentStreamEvent =
  | {
      type: "status";
      stage: AgentStreamStage;
      message: string;
    }
  | {
      type: "text_delta";
      delta: string;
    }
  | {
      type: "completed";
      response: AgentQueryResponse;
    }
  | {
      type: "error";
      code: string;
      message: string;
    };

export type ConversationStatus = "ACTIVE" | "ARCHIVED";
export type ConversationMessageRole = "USER" | "ASSISTANT";
export type MessageFeedbackRating = "UP" | "DOWN";

export interface ConversationSummary {
  id: string;
  title: string;
  status: ConversationStatus;
  lastMessagePreview: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  role: ConversationMessageRole;
  content: string;
  citations: AgentCitation[];
  feedback: MessageFeedbackRating | null;
  trace: AgentTraceSummary | null;
  createdAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
}

export interface MessageFeedbackRequest {
  rating: MessageFeedbackRating;
  comment?: string;
}

export interface MessageFeedbackResponse {
  messageId: string;
  rating: MessageFeedbackRating;
  updatedAt: string;
}

export type KnowledgeSpaceVisibility = "PUBLIC" | "RESTRICTED";
export type KnowledgeSpaceStatus = "ACTIVE" | "ARCHIVED";
export type KnowledgeDocumentStatus = "PROCESSING" | "READY" | "FAILED" | "ARCHIVED" | "DELETED";
export type KnowledgeAclPrincipalType = "ALL_EMPLOYEES" | "DEPARTMENT" | "ROLE" | "USER";
export type KnowledgeAclPermission = "READ" | "MANAGE";
export type KnowledgeAclEffect = "ALLOW" | "DENY";

export interface KnowledgeSpaceSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  departmentId: string | null;
  departmentName: string | null;
  visibility: KnowledgeSpaceVisibility;
  status: KnowledgeSpaceStatus;
  sagProvisioned: boolean;
  documentCount: number;
  readyDocumentCount: number;
  failedDocumentCount: number;
  updatedAt: string;
}

export interface KnowledgePrincipalOption {
  id: string;
  name: string;
}

export interface KnowledgeAdminMetrics {
  activeSpaces: number;
  totalDocuments: number;
  readyDocuments: number;
  failedDocuments: number;
  processingDocuments: number;
}

export interface KnowledgeAdminOverview {
  metrics: KnowledgeAdminMetrics;
  spaces: KnowledgeSpaceSummary[];
  departments: KnowledgePrincipalOption[];
  roles: KnowledgePrincipalOption[];
}

export interface KnowledgeDocumentSummary {
  id: string;
  spaceId: string;
  title: string;
  classification: "PUBLIC" | "INTERNAL" | "CONFIDENTIAL";
  status: KnowledgeDocumentStatus;
  mediaType: string;
  byteSize: number;
  versionNumber: number;
  sagDocumentId: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeAclEntry {
  id: string;
  principalType: KnowledgeAclPrincipalType;
  principalId: string | null;
  principalName: string;
  permission: KnowledgeAclPermission;
  effect: KnowledgeAclEffect;
}
