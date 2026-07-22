import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { AuthorizationModule } from "../authorization/authorization.module.js";
import { AgentQueryController } from "./agent-query.controller.js";
import { CitationValidator } from "./citation-validator.js";
import { EnterpriseAgentRuntime } from "./enterprise-agent.runtime.js";
import { SagClient } from "./sag.client.js";

@Module({
  imports: [AuthModule, AuthorizationModule],
  controllers: [AgentQueryController],
  providers: [CitationValidator, EnterpriseAgentRuntime, SagClient],
  exports: [EnterpriseAgentRuntime],
})
export class AgentModule {}
