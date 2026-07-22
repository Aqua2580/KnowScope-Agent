import type { AgentQueryResponse, AuthorizationScope } from "@enterprise-qa/contracts";

import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import type { AuthorizationService } from "../authorization/authorization.service.js";
import { AgentQueryController } from "./agent-query.controller.js";
import type { EnterpriseAgentRuntime } from "./enterprise-agent.runtime.js";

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
      citations: [],
      conversationId: "conversation-1",
      trace: {
        durationMs: 10,
        modelId: "deepseek-v4-flash",
        modelProvider: "deepseek",
        retrievalCount: 1,
        toolCallCount: 1,
        traceId: "trace-1",
      },
    };
    const authorization = {
      resolveKnowledgeScope: vi.fn().mockResolvedValue(scope),
    } as unknown as AuthorizationService;
    const runtime = {
      run: vi.fn().mockResolvedValue(answer),
    } as unknown as EnterpriseAgentRuntime;
    const principal: AuthenticatedPrincipal = {
      displayName: "HR Employee",
      email: null,
      realmRoles: ["employee"],
      subject: "keycloak-subject-hr",
    };

    await expect(
      new AgentQueryController(authorization, runtime).query(principal, {
        question: "How many leave days?",
      }),
    ).resolves.toEqual(answer);

    expect(authorization.resolveKnowledgeScope).toHaveBeenCalledWith(principal.subject);
    expect(runtime.run).toHaveBeenCalledWith({
      conversationId: undefined,
      question: "How many leave days?",
      scope,
    });
  });
});
