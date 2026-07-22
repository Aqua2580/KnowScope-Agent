import { Module } from "@nestjs/common";

import { AgentQueryController } from "../agent/agent-query.controller.js";
import { AgentModule } from "../agent/agent.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { AuthorizationModule } from "../authorization/authorization.module.js";
import { ConversationController } from "./conversation.controller.js";
import { ConversationRepository } from "./conversation.repository.js";
import { ConversationService } from "./conversation.service.js";
import { MysqlConversationRepository } from "./mysql-conversation.repository.js";

@Module({
  imports: [AgentModule, AuthModule, AuthorizationModule],
  controllers: [AgentQueryController, ConversationController],
  providers: [
    ConversationService,
    MysqlConversationRepository,
    { provide: ConversationRepository, useExisting: MysqlConversationRepository },
  ],
})
export class ConversationModule {}
