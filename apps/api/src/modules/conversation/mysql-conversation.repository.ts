import { randomUUID } from "node:crypto";

import { ConflictException, Injectable, NotFoundException, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type {
  AgentCitation,
  AgentTraceSummary,
  ConversationDetail,
  ConversationMessage,
  ConversationSummary,
  MessageFeedbackRating,
  MessageFeedbackResponse,
} from "@enterprise-qa/contracts";
import {
  createPool,
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";

import { hashAuditText, redactAuditValue } from "./audit-redactor.js";
import {
  type BeginConversationTurnInput,
  type BegunConversationTurn,
  type CompleteConversationTurnInput,
  type ConversationActor,
  type ConversationHistoryMessage,
  ConversationRepository,
  type FailConversationTurnInput,
  type SaveMessageFeedbackInput,
} from "./conversation.repository.js";

interface ConversationLockRow extends RowDataPacket {
  active_run_id: string | null;
  active_run_started_at: Date | string | null;
}

interface HistoryRow extends RowDataPacket {
  role: "USER" | "ASSISTANT";
  content: string;
  created_at: Date | string;
}

interface ConversationSummaryRow extends RowDataPacket {
  id: string;
  title: string;
  status: "ACTIVE" | "ARCHIVED";
  last_message_preview: string | null;
  message_count: number | string;
  created_at: Date | string;
  updated_at: Date | string;
}

interface MessageRow extends RowDataPacket {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  citations: AgentCitation[] | string | null;
  feedback: MessageFeedbackRating | null;
  created_at: Date | string;
  trace_id: string | null;
  model_provider: string | null;
  model_id: string | null;
  retrieval_count: number | string | null;
  tool_call_count: number | string | null;
  duration_ms: number | string | null;
  input_tokens: number | string | null;
  output_tokens: number | string | null;
  total_tokens: number | string | null;
  cache_read_tokens: number | string | null;
  cost_usd: number | string | null;
}

interface FeedbackRow extends RowDataPacket {
  rating: MessageFeedbackRating;
  updated_at: Date | string;
}

@Injectable()
export class MysqlConversationRepository extends ConversationRepository implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(config: ConfigService) {
    super();
    this.pool = createPool({
      enableKeepAlive: true,
      maxIdle: 4,
      queueLimit: 0,
      uri: config.getOrThrow<string>("DATABASE_URL"),
      waitForConnections: true,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async beginTurn(input: BeginConversationTurnInput): Promise<BegunConversationTurn> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const conversationId = input.conversationId ?? randomUUID();
      let history: ConversationHistoryMessage[] = [];

      if (input.conversationId) {
        const [rows] = await connection.execute<ConversationLockRow[]>(
          `SELECT active_run_id, active_run_started_at
             FROM conversations
            WHERE id = ? AND organization_id = ? AND user_id = ? AND status = 'ACTIVE'
            LIMIT 1 FOR UPDATE`,
          [conversationId, input.actor.organizationId, input.actor.userId],
        );
        const conversation = rows[0];
        if (!conversation) throw new NotFoundException("会话不存在、已归档或不属于当前用户");
        await this.releaseStaleRun(connection, conversationId, conversation);
        if (conversation.active_run_id && !this.isStale(conversation.active_run_started_at)) {
          throw new ConflictException("该会话已有一个问题正在处理中");
        }
        history = await this.loadRecentHistory(connection, conversationId);
      } else {
        await connection.execute(
          `INSERT INTO conversations (id, organization_id, user_id, title)
           VALUES (?, ?, ?, ?)`,
          [
            conversationId,
            input.actor.organizationId,
            input.actor.userId,
            this.createTitle(input.question),
          ],
        );
      }

      await connection.execute(
        `INSERT INTO messages (id, conversation_id, role, content)
         VALUES (?, ?, 'USER', ?)`,
        [input.userMessageId, conversationId, input.question],
      );
      await connection.execute(
        `INSERT INTO agent_runs (id, conversation_id, user_message_id)
         VALUES (?, ?, ?)`,
        [input.runId, conversationId, input.userMessageId],
      );
      await connection.execute(
        `UPDATE conversations
            SET active_run_id = ?, active_run_started_at = CURRENT_TIMESTAMP(3),
                updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [input.runId, conversationId],
      );
      await this.insertAudit(connection, input.actor, {
        action: "AGENT_QUERY_STARTED",
        metadata: {
          historyMessageCount: history.length,
          questionLength: input.question.length,
          questionSha256: hashAuditText(input.question),
        },
        outcome: "SUCCESS",
        requestId: input.runId,
        resourceId: conversationId,
      });
      await connection.commit();
      return { conversationId, history, runId: input.runId, userMessageId: input.userMessageId };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async completeTurn(input: CompleteConversationTurnInput): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await this.assertOwnedActiveRun(connection, input.actor, input.conversationId, input.runId);
      await connection.execute(
        `INSERT INTO messages (id, conversation_id, role, content, citations, agent_trace_id)
         VALUES (?, ?, 'ASSISTANT', ?, ?, ?)`,
        [
          input.assistantMessageId,
          input.conversationId,
          input.answer,
          JSON.stringify(input.citations),
          input.runId,
        ],
      );
      await connection.execute(
        `UPDATE agent_runs
            SET status = 'COMPLETED', model_provider = ?, model_id = ?, retrieval_count = ?,
                tool_call_count = ?, duration_ms = ?, input_tokens = ?, output_tokens = ?,
                total_tokens = ?, cache_read_tokens = ?, cost_usd = ?,
                completed_at = CURRENT_TIMESTAMP(3)
          WHERE id = ? AND conversation_id = ? AND status = 'RUNNING'`,
        [
          input.trace.modelProvider,
          input.trace.modelId,
          input.trace.retrievalCount,
          input.trace.toolCallCount,
          input.trace.durationMs,
          input.trace.inputTokens,
          input.trace.outputTokens,
          input.trace.totalTokens,
          input.trace.cacheReadTokens,
          input.trace.costUsd,
          input.runId,
          input.conversationId,
        ],
      );
      await connection.execute(
        `UPDATE conversations
            SET active_run_id = NULL, active_run_started_at = NULL,
                updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ? AND active_run_id = ?`,
        [input.conversationId, input.runId],
      );
      await this.insertAudit(connection, input.actor, {
        action: "AGENT_QUERY_COMPLETED",
        metadata: {
          durationMs: input.trace.durationMs,
          evidenceCount: input.citations.length,
          inputTokens: input.trace.inputTokens,
          outputTokens: input.trace.outputTokens,
          retrievalCount: input.trace.retrievalCount,
        },
        outcome: "SUCCESS",
        requestId: input.runId,
        resourceId: input.conversationId,
      });
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async failTurn(input: FailConversationTurnInput): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        `UPDATE agent_runs
            SET status = 'FAILED', failure_code = ?, completed_at = CURRENT_TIMESTAMP(3)
          WHERE id = ? AND conversation_id = ? AND status = 'RUNNING'`,
        [input.failureCode, input.runId, input.conversationId],
      );
      await connection.execute(
        `UPDATE conversations
            SET active_run_id = NULL, active_run_started_at = NULL,
                updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ? AND organization_id = ? AND user_id = ? AND active_run_id = ?`,
        [input.conversationId, input.actor.organizationId, input.actor.userId, input.runId],
      );
      await this.insertAudit(connection, input.actor, {
        action: "AGENT_QUERY_FAILED",
        metadata: { failureCode: input.failureCode },
        outcome: "FAILURE",
        requestId: input.runId,
        resourceId: input.conversationId,
      });
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async list(actor: ConversationActor, limit: number): Promise<ConversationSummary[]> {
    const safeLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
    const [rows] = await this.pool.query<ConversationSummaryRow[]>(
      `SELECT c.id, c.title, c.status, c.created_at, c.updated_at,
              COUNT(m.id) AS message_count,
              (SELECT LEFT(m2.content, 120)
                 FROM messages m2
                WHERE m2.conversation_id = c.id
                ORDER BY m2.created_at DESC, m2.id DESC LIMIT 1) AS last_message_preview
         FROM conversations c
         LEFT JOIN messages m ON m.conversation_id = c.id
        WHERE c.organization_id = ? AND c.user_id = ?
        GROUP BY c.id, c.title, c.status, c.created_at, c.updated_at
        ORDER BY c.updated_at DESC
        LIMIT ${safeLimit}`,
      [actor.organizationId, actor.userId],
    );
    return rows.map((row) => this.mapSummary(row));
  }

  async get(actor: ConversationActor, conversationId: string): Promise<ConversationDetail | null> {
    const [summaries] = await this.pool.execute<ConversationSummaryRow[]>(
      `SELECT c.id, c.title, c.status, c.created_at, c.updated_at,
              COUNT(m.id) AS message_count,
              (SELECT LEFT(m2.content, 120)
                 FROM messages m2
                WHERE m2.conversation_id = c.id
                ORDER BY m2.created_at DESC, m2.id DESC LIMIT 1) AS last_message_preview
         FROM conversations c
         LEFT JOIN messages m ON m.conversation_id = c.id
        WHERE c.id = ? AND c.organization_id = ? AND c.user_id = ?
        GROUP BY c.id, c.title, c.status, c.created_at, c.updated_at`,
      [conversationId, actor.organizationId, actor.userId],
    );
    const summary = summaries[0];
    if (!summary) return null;

    const [rows] = await this.pool.execute<MessageRow[]>(
      `SELECT m.id, m.role, m.content, m.citations, m.created_at,
              mf.rating AS feedback, ar.id AS trace_id, ar.model_provider, ar.model_id,
              ar.retrieval_count, ar.tool_call_count, ar.duration_ms, ar.input_tokens,
              ar.output_tokens, ar.total_tokens, ar.cache_read_tokens, ar.cost_usd
         FROM messages m
         LEFT JOIN message_feedback mf ON mf.message_id = m.id AND mf.user_id = ?
         LEFT JOIN agent_runs ar ON ar.id = m.agent_trace_id AND ar.status = 'COMPLETED'
        WHERE m.conversation_id = ? AND m.role IN ('USER', 'ASSISTANT')
        ORDER BY m.created_at, m.id`,
      [actor.userId, conversationId],
    );
    return { ...this.mapSummary(summary), messages: rows.map((row) => this.mapMessage(row)) };
  }

  async archive(actor: ConversationActor, conversationId: string): Promise<boolean> {
    const [result] = await this.pool.execute<ResultSetHeader>(
      `UPDATE conversations
          SET status = 'ARCHIVED', updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ? AND organization_id = ? AND user_id = ?
          AND status = 'ACTIVE' AND active_run_id IS NULL`,
      [conversationId, actor.organizationId, actor.userId],
    );
    return result.affectedRows > 0;
  }

  async saveFeedback(input: SaveMessageFeedbackInput): Promise<MessageFeedbackResponse | null> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [messages] = await connection.execute<RowDataPacket[]>(
        `SELECT m.id
           FROM messages m
           JOIN conversations c ON c.id = m.conversation_id
          WHERE m.id = ? AND m.conversation_id = ? AND m.role = 'ASSISTANT'
            AND c.organization_id = ? AND c.user_id = ?
          LIMIT 1 FOR UPDATE`,
        [input.messageId, input.conversationId, input.actor.organizationId, input.actor.userId],
      );
      if (!messages[0]) {
        await connection.rollback();
        return null;
      }
      await connection.execute(
        `INSERT INTO message_feedback (id, message_id, user_id, rating, comment)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE rating = VALUES(rating), comment = VALUES(comment),
                                 updated_at = CURRENT_TIMESTAMP(3)`,
        [randomUUID(), input.messageId, input.actor.userId, input.rating, input.comment],
      );
      await this.insertAudit(connection, input.actor, {
        action: "MESSAGE_FEEDBACK_SAVED",
        metadata: {
          commentLength: input.comment?.length ?? 0,
          rating: input.rating,
        },
        outcome: "SUCCESS",
        requestId: null,
        resourceId: input.messageId,
      });
      const [feedbackRows] = await connection.execute<FeedbackRow[]>(
        `SELECT rating, updated_at FROM message_feedback
          WHERE message_id = ? AND user_id = ? LIMIT 1`,
        [input.messageId, input.actor.userId],
      );
      await connection.commit();
      const feedback = feedbackRows[0]!;
      return {
        messageId: input.messageId,
        rating: feedback.rating,
        updatedAt: this.toIso(feedback.updated_at),
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  private async loadRecentHistory(
    connection: PoolConnection,
    conversationId: string,
  ): Promise<ConversationHistoryMessage[]> {
    const [rows] = await connection.execute<HistoryRow[]>(
      `SELECT recent.role, recent.content, recent.created_at
         FROM (
           SELECT role, content, created_at, id
             FROM messages
            WHERE conversation_id = ? AND role IN ('USER', 'ASSISTANT')
            ORDER BY created_at DESC, id DESC
            LIMIT 12
         ) recent
        ORDER BY recent.created_at, recent.id`,
      [conversationId],
    );
    return rows.map((row) => ({
      content: row.content,
      createdAt: this.toIso(row.created_at),
      role: row.role,
    }));
  }

  private async releaseStaleRun(
    connection: PoolConnection,
    conversationId: string,
    conversation: ConversationLockRow,
  ): Promise<void> {
    if (!conversation.active_run_id || !this.isStale(conversation.active_run_started_at)) return;
    await connection.execute(
      `UPDATE agent_runs
          SET status = 'FAILED', failure_code = 'STALE_RUN_RECOVERED',
              completed_at = CURRENT_TIMESTAMP(3)
        WHERE id = ? AND status = 'RUNNING'`,
      [conversation.active_run_id],
    );
    await connection.execute(
      `UPDATE conversations SET active_run_id = NULL, active_run_started_at = NULL
        WHERE id = ? AND active_run_id = ?`,
      [conversationId, conversation.active_run_id],
    );
  }

  private isStale(value: Date | string | null): boolean {
    if (!value) return true;
    return Date.now() - new Date(value).getTime() > 5 * 60 * 1000;
  }

  private async assertOwnedActiveRun(
    connection: PoolConnection,
    actor: ConversationActor,
    conversationId: string,
    runId: string,
  ): Promise<void> {
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT id FROM conversations
        WHERE id = ? AND organization_id = ? AND user_id = ? AND active_run_id = ?
        LIMIT 1 FOR UPDATE`,
      [conversationId, actor.organizationId, actor.userId, runId],
    );
    if (!rows[0]) throw new ConflictException("会话运行状态已变化，无法保存回答");
  }

  private async insertAudit(
    connection: PoolConnection,
    actor: ConversationActor,
    input: {
      action: string;
      metadata: Record<string, unknown>;
      outcome: "SUCCESS" | "DENIED" | "FAILURE";
      requestId: string | null;
      resourceId: string;
    },
  ): Promise<void> {
    await connection.execute(
      `INSERT INTO audit_logs
        (id, organization_id, actor_user_id, action, resource_type, resource_id,
         outcome, request_id, metadata)
       VALUES (?, ?, ?, ?, 'CONVERSATION', ?, ?, ?, ?)`,
      [
        randomUUID(),
        actor.organizationId,
        actor.userId,
        input.action,
        input.resourceId,
        input.outcome,
        input.requestId,
        JSON.stringify(redactAuditValue(input.metadata)),
      ],
    );
  }

  private mapSummary(row: ConversationSummaryRow): ConversationSummary {
    return {
      createdAt: this.toIso(row.created_at),
      id: row.id,
      lastMessagePreview: row.last_message_preview,
      messageCount: Number(row.message_count),
      status: row.status,
      title: row.title,
      updatedAt: this.toIso(row.updated_at),
    };
  }

  private mapMessage(row: MessageRow): ConversationMessage {
    return {
      citations: this.parseCitations(row.citations),
      content: row.content,
      createdAt: this.toIso(row.created_at),
      feedback: row.feedback,
      id: row.id,
      role: row.role,
      trace: row.trace_id ? this.mapTrace(row) : null,
    };
  }

  private mapTrace(row: MessageRow): AgentTraceSummary {
    return {
      cacheReadTokens: this.nullableNumber(row.cache_read_tokens),
      costUsd: this.nullableNumber(row.cost_usd),
      durationMs: Number(row.duration_ms ?? 0),
      inputTokens: this.nullableNumber(row.input_tokens),
      modelId: row.model_id ?? "unknown",
      modelProvider: row.model_provider ?? "unknown",
      outputTokens: this.nullableNumber(row.output_tokens),
      retrievalCount: Number(row.retrieval_count ?? 0),
      toolCallCount: Number(row.tool_call_count ?? 0),
      totalTokens: this.nullableNumber(row.total_tokens),
      traceId: row.trace_id!,
    };
  }

  private parseCitations(value: AgentCitation[] | string | null): AgentCitation[] {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? (parsed as AgentCitation[]) : [];
    } catch {
      return [];
    }
  }

  private nullableNumber(value: number | string | null): number | null {
    return value === null ? null : Number(value);
  }

  private createTitle(question: string): string {
    const normalized = question.replace(/\s+/g, " ").trim();
    return normalized.length <= 60 ? normalized : `${normalized.slice(0, 59)}…`;
  }

  private toIso(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  }
}
