import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AgentQueryResponse } from "@enterprise-qa/contracts";

import { CurrentPrincipal } from "../auth/current-principal.decorator.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { OidcAuthGuard } from "../auth/oidc-auth.guard.js";
import { AuthorizationService } from "../authorization/authorization.service.js";
import { AgentQueryDto } from "./agent-query.dto.js";
import { EnterpriseAgentRuntime } from "./enterprise-agent.runtime.js";

@ApiTags("agent")
@ApiBearerAuth()
@Controller("agent")
export class AgentQueryController {
  constructor(
    private readonly authorization: AuthorizationService,
    private readonly runtime: EnterpriseAgentRuntime,
  ) {}

  @Post("query")
  @UseGuards(OidcAuthGuard)
  @ApiOperation({ summary: "Ask a question using only the employee's authorized knowledge" })
  async query(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() request: AgentQueryDto,
  ): Promise<AgentQueryResponse> {
    const scope = await this.authorization.resolveKnowledgeScope(principal.subject);
    return this.runtime.run({
      conversationId: request.conversationId,
      question: request.question,
      scope,
    });
  }
}
