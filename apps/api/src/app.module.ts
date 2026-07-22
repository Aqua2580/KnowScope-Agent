import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { validateEnvironment } from "./config/environment.js";
import { AgentModule } from "./modules/agent/agent.module.js";
import { ConversationModule } from "./modules/conversation/conversation.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { KnowledgeManagementModule } from "./modules/knowledge-management/knowledge-management.module.js";
import { OperationalModule } from "./modules/operational/operational.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      cache: true,
      envFilePath: ["../../.env", ".env"],
      isGlobal: true,
      validate: validateEnvironment,
    }),
    HealthModule,
    AgentModule,
    ConversationModule,
    KnowledgeManagementModule,
    OperationalModule,
  ],
})
export class AppModule {}
