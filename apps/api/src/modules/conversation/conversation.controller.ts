import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ConversationDetail,
  ConversationSummary,
  MessageFeedbackResponse,
} from "@enterprise-qa/contracts";

import { CurrentPrincipal } from "../auth/current-principal.decorator.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { OidcAuthGuard } from "../auth/oidc-auth.guard.js";
import { AuthorizationService } from "../authorization/authorization.service.js";
import { SaveMessageFeedbackDto } from "./conversation.dto.js";
import { ConversationService } from "./conversation.service.js";

@ApiTags("conversations")
@ApiBearerAuth()
@UseGuards(OidcAuthGuard)
@Controller("conversations")
export class ConversationController {
  constructor(
    private readonly authorization: AuthorizationService,
    private readonly service: ConversationService,
  ) {}

  @Get()
  @ApiOperation({ summary: "List the authenticated employee's conversations" })
  async list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query("limit", new DefaultValuePipe(30), ParseIntPipe) limit: number,
  ): Promise<ConversationSummary[]> {
    const scope = await this.authorization.resolveKnowledgeScope(principal.subject);
    return this.service.list(scope, limit);
  }

  @Get(":conversationId")
  async get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("conversationId", ParseUUIDPipe) conversationId: string,
  ): Promise<ConversationDetail> {
    const scope = await this.authorization.resolveKnowledgeScope(principal.subject);
    return this.service.get(scope, conversationId);
  }

  @Post(":conversationId/archive")
  @HttpCode(204)
  async archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("conversationId", ParseUUIDPipe) conversationId: string,
  ): Promise<void> {
    const scope = await this.authorization.resolveKnowledgeScope(principal.subject);
    await this.service.archive(scope, conversationId);
  }

  @Put(":conversationId/messages/:messageId/feedback")
  async saveFeedback(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param("conversationId", ParseUUIDPipe) conversationId: string,
    @Param("messageId", ParseUUIDPipe) messageId: string,
    @Body() input: SaveMessageFeedbackDto,
  ): Promise<MessageFeedbackResponse> {
    const scope = await this.authorization.resolveKnowledgeScope(principal.subject);
    return this.service.saveFeedback(scope, conversationId, messageId, input);
  }
}
