import { Body, Controller, HttpException, Post, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from "@nestjs/swagger";
import type { AgentQueryResponse, AgentStreamEvent } from "@enterprise-qa/contracts";

import { CurrentPrincipal } from "../auth/current-principal.decorator.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { OidcAuthGuard } from "../auth/oidc-auth.guard.js";
import { AuthorizationService } from "../authorization/authorization.service.js";
import { ConversationService } from "../conversation/conversation.service.js";
import { AgentQueryDto } from "./agent-query.dto.js";

interface EventStreamResponse {
  destroyed: boolean;
  writableEnded: boolean;
  end(): void;
  flushHeaders(): void;
  setHeader(name: string, value: string): void;
  write(chunk: string): boolean;
}

@ApiTags("agent")
@ApiBearerAuth()
@Controller("agent")
export class AgentQueryController {
  constructor(
    private readonly authorization: AuthorizationService,
    private readonly conversations: ConversationService,
  ) {}

  @Post("query")
  @UseGuards(OidcAuthGuard)
  @ApiOperation({ summary: "Ask a question using only the employee's authorized knowledge" })
  async query(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() request: AgentQueryDto,
  ): Promise<AgentQueryResponse> {
    const scope = await this.authorization.resolveKnowledgeScope(principal.subject);
    return this.conversations.run(scope, request);
  }

  @Post("query/stream")
  @UseGuards(OidcAuthGuard)
  @ApiProduces("text/event-stream")
  @ApiOperation({ summary: "Stream an answer using only the employee's authorized knowledge" })
  async streamQuery(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() request: AgentQueryDto,
    @Res() response: EventStreamResponse,
  ): Promise<void> {
    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "no-cache, no-transform");
    response.setHeader("Connection", "keep-alive");
    response.setHeader("X-Accel-Buffering", "no");
    response.flushHeaders();

    const write = (event: AgentStreamEvent): void => {
      if (response.destroyed || response.writableEnded) return;
      response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    };

    try {
      write({ message: "正在确认企业身份与知识访问范围", stage: "authorizing", type: "status" });
      const scope = await this.authorization.resolveKnowledgeScope(principal.subject);
      const result = await this.conversations.run(scope, request, { onEvent: write });
      write({ response: result, type: "completed" });
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 500;
      const message =
        status === 403
          ? "当前身份没有可用于回答此问题的知识权限"
          : status === 503
            ? "问答服务尚未配置完成或暂时不可用"
            : "问答处理失败，请稍后重试";
      write({ code: `HTTP_${status}`, message, type: "error" });
    } finally {
      if (!response.writableEnded) response.end();
    }
  }
}
