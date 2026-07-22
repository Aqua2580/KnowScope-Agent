import type { AgentQueryResponse, AuthorizationScope } from "@enterprise-qa/contracts";

import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import type { AuthorizationService } from "../authorization/authorization.service.js";
import type { ConversationService } from "../conversation/conversation.service.js";
import { AgentQueryController } from "./agent-query.controller.js";

describe("AgentQueryController", () => {
  it("derives scope from the verified subject and never accepts source ids from the request", async () => {
    const scope: AuthorizationScope = {
      aclVersion: 3,
      allowedSourceIds: ["source-hr"],
      allowedSpaceIds: ["space-hr"],
      deniedDocumentIds: [],
      organizationId: "organization-nova",
      userId: "user-hr",
    };
    const answer: AgentQueryResponse = {
      answer: "Ten days [E1]",
      assistantMessageId: "assistant-message-1",
      citations: [],
      conversationId: "conversation-1",
      trace: {
        durationMs: 10,
        cacheReadTokens: 0,
        costUsd: 0.0001,
        inputTokens: 100,
        modelId: "deepseek-v4-flash",
        modelProvider: "deepseek",
        outputTokens: 20,
        retrievalCount: 1,
        toolCallCount: 1,
        totalTokens: 120,
        traceId: "trace-1",
      },
      userMessageId: "user-message-1",
    };
    const authorization = {
      resolveKnowledgeScope: vi.fn().mockResolvedValue(scope),
    } as unknown as AuthorizationService;
    const conversations = {
      run: vi.fn().mockResolvedValue(answer),
    } as unknown as ConversationService;
    const principal: AuthenticatedPrincipal = {
      displayName: "HR Employee",
      email: null,
      realmRoles: ["employee"],
      subject: "keycloak-subject-hr",
    };

    await expect(
      new AgentQueryController(authorization, conversations).query(principal, {
        question: "How many leave days?",
      }),
    ).resolves.toEqual(answer);

    expect(authorization.resolveKnowledgeScope).toHaveBeenCalledWith(principal.subject);
    expect(conversations.run).toHaveBeenCalledWith(scope, {
      question: "How many leave days?",
    });
  });

  it("streams authorization, runtime events, and the validated final response", async () => {
    const scope: AuthorizationScope = {
      aclVersion: 3,
      allowedSourceIds: ["source-hr"],
      allowedSpaceIds: ["space-hr"],
      deniedDocumentIds: [],
      organizationId: "organization-nova",
      userId: "user-hr",
    };
    const answer: AgentQueryResponse = {
      answer: "Ten days [E1]",
      assistantMessageId: "assistant-message-1",
      citations: [],
      conversationId: "conversation-1",
      trace: {
        durationMs: 10,
        cacheReadTokens: 0,
        costUsd: 0.0001,
        inputTokens: 100,
        modelId: "deepseek-v4-flash",
        modelProvider: "deepseek",
        outputTokens: 20,
        retrievalCount: 1,
        toolCallCount: 1,
        totalTokens: 120,
        traceId: "trace-1",
      },
      userMessageId: "user-message-1",
    };
    const authorization = {
      resolveKnowledgeScope: vi.fn().mockResolvedValue(scope),
    } as unknown as AuthorizationService;
    const conversations = {
      run: vi.fn().mockImplementation(async (_scope, _input, options) => {
        options.onEvent({ message: "retrieving", stage: "retrieving", type: "status" });
        options.onEvent({ delta: "Ten days [E1]", type: "text_delta" });
        return answer;
      }),
    } as unknown as ConversationService;
    const writes: string[] = [];
    const response = {
      destroyed: false,
      end: vi.fn(),
      flushHeaders: vi.fn(),
      setHeader: vi.fn(),
      writableEnded: false,
      write: vi.fn((chunk: string) => {
        writes.push(chunk);
      }),
    };
    const principal: AuthenticatedPrincipal = {
      displayName: "HR Employee",
      email: null,
      realmRoles: ["employee"],
      subject: "keycloak-subject-hr",
    };

    await new AgentQueryController(authorization, conversations).streamQuery(
      principal,
      { question: "How many leave days?" },
      response as never,
    );

    expect(writes.join("\n")).toContain('"stage":"authorizing"');
    expect(writes.join("\n")).toContain('"stage":"retrieving"');
    expect(writes.join("\n")).toContain('"type":"text_delta"');
    expect(writes.join("\n")).toContain('"type":"completed"');
    expect(response.end).toHaveBeenCalledOnce();
  });
});
