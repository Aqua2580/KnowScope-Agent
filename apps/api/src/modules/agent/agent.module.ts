import { Module } from "@nestjs/common";

import { CitationValidator } from "./citation-validator.js";
import { EnterpriseAgentRuntime } from "./enterprise-agent.runtime.js";
import { SagClient } from "./sag.client.js";

@Module({
  providers: [CitationValidator, EnterpriseAgentRuntime, SagClient],
  exports: [EnterpriseAgentRuntime, SagClient],
})
export class AgentModule {}
