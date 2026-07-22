import { randomUUID } from "node:crypto";

import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import type {
  AgentQueryResponse,
  AgentStreamEvent,
  AuthorizationScope,
  ConversationDetail,
  ConversationSummary,
  MessageFeedbackRequest,
  MessageFeedbackResponse,
} from "@enterprise-qa/contracts";

import { EnterpriseAgentRuntime } from "../agent/enterprise-agent.runtime.js";
import {
  type ConversationActor,
  ConversationRepository,
} from "./conversation.repository.js";

export interface RunConversationOptions {
  onEvent?: (event: Extract<AgentStreamEvent, { type: "status" | "text_delta" }>) => void;
}

@Injectable()
export class ConversationService {
  private readonly logger = new Logger(ConversationService.name);

  constructor(
    private readonly repository: ConversationRepository,
    private readonly runtime: EnterpriseAgentRuntime,
  ) {}

  async run(
    scope: AuthorizationScope,
    input: { conversationId?: string; question: string },
    options: RunConversationOptions = {},
  ): Promise<AgentQueryResponse> {
    const actor = this.actor(scope);
    const runId = randomUUID();
    const userMessageId = randomUUID();
    const turn = await this.repository.beginTurn({
      actor,
      conversationId: input.conversationId,
      question: input.question,
      runId,
      userMessageId,
    });

    try {
      const result = await this.runtime.run(
        {
          conversationId: turn.conversationId,
          history: turn.history,
          question: input.question,
          scope,
          traceId: runId,
        },
        options,
      );
      const assistantMessageId = randomUUID();
      await this.repository.completeTurn({
        actor,
        answer: result.answer,
        assistantMessageId,
        citations: result.citations,
        conversationId: turn.conversationId,
        runId,
        trace: result.trace,
      });
      return { ...result, assistantMessageId, userMessageId };
    } catch (error) {
      try {
        await this.repository.failTurn({
          actor,
          conversationId: turn.conversationId,
          failureCode: this.failureCode(error),
          runId,
        });
      } catch (cleanupError) {
        this.logger.error("Failed to release conversation run after agent error", cleanupError);
      }
      throw error;
    }
  }

  list(scope: AuthorizationScope, limit = 30): Promise<ConversationSummary[]> {
    return this.repository.list(this.actor(scope), limit);
  }

  async get(scope: AuthorizationScope, conversationId: string): Promise<ConversationDetail> {
    const conversation = await this.repository.get(this.actor(scope), conversationId);
    if (!conversation) throw new NotFoundException("会话不存在或不属于当前用户");
    return conversation;
  }

  async archive(scope: AuthorizationScope, conversationId: string): Promise<void> {
    const archived = await this.repository.archive(this.actor(scope), conversationId);
    if (!archived) throw new ConflictException("会话不存在、已归档或仍有问题正在处理中");
  }

  async saveFeedback(
    scope: AuthorizationScope,
    conversationId: string,
    messageId: string,
    input: MessageFeedbackRequest,
  ): Promise<MessageFeedbackResponse> {
    const feedback = await this.repository.saveFeedback({
      actor: this.actor(scope),
      comment: input.comment?.trim() || null,
      conversationId,
      messageId,
      rating: input.rating,
    });
    if (!feedback) throw new NotFoundException("回答消息不存在或不属于当前用户");
    return feedback;
  }

  private actor(scope: AuthorizationScope): ConversationActor {
    return { organizationId: scope.organizationId, userId: scope.userId };
  }

  private failureCode(error: unknown): string {
    if (error instanceof HttpException) return `HTTP_${error.getStatus()}`;
    if (error instanceof Error && error.name) {
      return error.name.replace(/[^A-Za-z0-9_]/g, "_").toUpperCase().slice(0, 128);
    }
    return "UNKNOWN_ERROR";
  }
}
