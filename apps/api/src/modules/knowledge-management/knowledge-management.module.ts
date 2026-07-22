import { Module } from "@nestjs/common";

import { AgentModule } from "../agent/agent.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { KnowledgeManagementController } from "./knowledge-management.controller.js";
import { KnowledgeManagementRepository } from "./knowledge-management.repository.js";
import { KnowledgeManagementService } from "./knowledge-management.service.js";
import { KnowledgeSyncCoordinator } from "./knowledge-sync.coordinator.js";
import { MysqlKnowledgeManagementRepository } from "./mysql-knowledge-management.repository.js";
import { KnowledgeObjectStorage, S3KnowledgeObjectStorage } from "./object-storage.service.js";
import { KnowledgeTextExtractionService } from "./text-extraction.service.js";

@Module({
  imports: [AuthModule, AgentModule],
  controllers: [KnowledgeManagementController],
  providers: [
    KnowledgeManagementService,
    KnowledgeSyncCoordinator,
    KnowledgeTextExtractionService,
    MysqlKnowledgeManagementRepository,
    S3KnowledgeObjectStorage,
    { provide: KnowledgeManagementRepository, useExisting: MysqlKnowledgeManagementRepository },
    { provide: KnowledgeObjectStorage, useExisting: S3KnowledgeObjectStorage },
  ],
})
export class KnowledgeManagementModule {}
