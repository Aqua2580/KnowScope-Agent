import { ServiceUnavailableException } from "@nestjs/common";
import type { AgentRunResult, EnterpriseAgentRuntime } from "../agent/enterprise-agent.runtime.js";
import type {
  BegunConversationTurn,
  ConversationRepository,
} from "./conversation.repository.js";
import { ConversationService } from "./conversation.service.js";

const scope = {
  aclVersion: 7,
  allowedSourceIds: ["source-hr"],
  allowedSpaceIds: ["space-hr"],
  deniedDocumentIds: [],
  organizationId: "organization-1",
  userId: "user-1",
};

function repositoryMock() {
  return {
    archive: vi.fn(),
    beginTurn: vi.fn(),
    completeTurn: vi.fn(),
    failTurn: vi.fn(),
    get: vi.fn(),
    list: vi.fn(),
    saveFeedback: vi.fn(),
  } as unknown as ConversationRepository;
}

function runtimeResult(): AgentRunResult {
  return {
    answer: "年假按照司龄计算 [E1]",
    citations: [{ documentId: "document-1", evidenceId: "E1", sourceUrl: null, title: "休假制度" }],
    conversationId: "conversation-1",
    trace: {
      cacheReadTokens: 20,
      costUsd: 0.00042,
      durationMs: 880,
      inputTokens: 320,
      modelId: "deepseek-chat",
      modelProvider: "deepseek",
      outputTokens: 80,
      retrievalCount: 1,
      toolCallCount: 1,
      totalTokens: 400,
      traceId: "run-1",
    },
  };
}

describe("ConversationService", () => {
  it("persists a completed Pi Agent turn with history, citations, trace, and message ids", async () => {
    const repository = repositoryMock();
    const begun: BegunConversationTurn = {
      conversationId: "conversation-1",
      history: [
        { content: "年假怎么算？", createdAt: "2026-07-22T08:00:00.000Z", role: "USER" },
        { content: "按司龄计算 [E1]", createdAt: "2026-07-22T08:00:01.000Z", role: "ASSISTANT" },
      ],
      runId: "ignored-by-service",
      userMessageId: "ignored-by-service",
    };
    vi.mocked(repository.beginTurn).mockResolvedValue(begun);
    vi.mocked(repository.completeTurn).mockResolvedValue();
    const runtime = { run: vi.fn().mockResolvedValue(runtimeResult()) } as unknown as EnterpriseAgentRuntime;
    const service = new ConversationService(repository, runtime);

    const result = await service.run(scope, {
      conversationId: "conversation-1",
      question: "那试用期员工呢？",
    });

    expect(runtime.run).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "conversation-1",
        history: begun.history,
        question: "那试用期员工呢？",
        scope,
      }),
      {},
    );
    expect(repository.completeTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        answer: "年假按照司龄计算 [E1]",
        citations: runtimeResult().citations,
        conversationId: "conversation-1",
        trace: runtimeResult().trace,
      }),
    );
    expect(result.userMessageId).toMatch(/[0-9a-f-]{36}/);
    expect(result.assistantMessageId).toMatch(/[0-9a-f-]{36}/);
  });

  it("marks the run failed and preserves the original runtime error", async () => {
    const repository = repositoryMock();
    vi.mocked(repository.beginTurn).mockResolvedValue({
      conversationId: "conversation-1",
      history: [],
      runId: "ignored-by-service",
      userMessageId: "ignored-by-service",
    });
    vi.mocked(repository.failTurn).mockResolvedValue();
    const runtimeError = new ServiceUnavailableException("model unavailable");
    const runtime = { run: vi.fn().mockRejectedValue(runtimeError) } as unknown as EnterpriseAgentRuntime;
    const service = new ConversationService(repository, runtime);

    await expect(service.run(scope, { question: "查询制度" })).rejects.toBe(runtimeError);
    expect(repository.failTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "conversation-1",
        failureCode: "HTTP_503",
      }),
    );
  });

  it("does not allow feedback when the repository cannot prove message ownership", async () => {
    const repository = repositoryMock();
    vi.mocked(repository.saveFeedback).mockResolvedValue(null);
    const service = new ConversationService(repository, {} as EnterpriseAgentRuntime);

    await expect(
      service.saveFeedback(scope, "conversation-1", "message-1", { rating: "DOWN" }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
