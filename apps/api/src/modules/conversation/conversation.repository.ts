import type {
  AgentCitation,
  AgentTraceSummary,
  ConversationDetail,
  ConversationSummary,
  MessageFeedbackRating,
  MessageFeedbackResponse,
} from "@enterprise-qa/contracts";

export interface ConversationActor {
  organizationId: string;
  userId: string;
}

export interface ConversationHistoryMessage {
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: string;
}

export interface BeginConversationTurnInput {
  actor: ConversationActor;
  conversationId?: string;
  question: string;
  runId: string;
  userMessageId: string;
}

export interface BegunConversationTurn {
  conversationId: string;
  history: ConversationHistoryMessage[];
  runId: string;
  userMessageId: string;
}

export interface CompleteConversationTurnInput {
  actor: ConversationActor;
  answer: string;
  assistantMessageId: string;
  citations: readonly AgentCitation[];
  conversationId: string;
  runId: string;
  trace: AgentTraceSummary;
}

export interface FailConversationTurnInput {
  actor: ConversationActor;
  conversationId: string;
  failureCode: string;
  runId: string;
}

export interface SaveMessageFeedbackInput {
  actor: ConversationActor;
  comment: string | null;
  conversationId: string;
  messageId: string;
  rating: MessageFeedbackRating;
}

export abstract class ConversationRepository {
  abstract beginTurn(input: BeginConversationTurnInput): Promise<BegunConversationTurn>;
  abstract completeTurn(input: CompleteConversationTurnInput): Promise<void>;
  abstract failTurn(input: FailConversationTurnInput): Promise<void>;
  abstract list(actor: ConversationActor, limit: number): Promise<ConversationSummary[]>;
  abstract get(actor: ConversationActor, conversationId: string): Promise<ConversationDetail | null>;
  abstract archive(actor: ConversationActor, conversationId: string): Promise<boolean>;
  abstract saveFeedback(input: SaveMessageFeedbackInput): Promise<MessageFeedbackResponse | null>;
}
