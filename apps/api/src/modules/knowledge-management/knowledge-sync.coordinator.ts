import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { SagClient } from "../agent/sag.client.js";
import { SagDocumentSyncService } from "../knowledge-sync/sag-document-sync.service.js";
import { KnowledgeManagementRepository } from "./knowledge-management.repository.js";
import { KnowledgeObjectStorage } from "./object-storage.service.js";

@Injectable()
export class KnowledgeSyncCoordinator implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KnowledgeSyncCoordinator.name);
  private readonly syncService: SagDocumentSyncService;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly repository: KnowledgeManagementRepository,
    private readonly storage: KnowledgeObjectStorage,
    sagClient: SagClient,
  ) {
    this.syncService = new SagDocumentSyncService(sagClient, repository);
  }

  onModuleInit(): void {
    if (this.config.get<string>("KNOWLEDGE_SYNC_WORKER_ENABLED", "true") !== "true") return;
    const intervalMs = this.config.get<number>("KNOWLEDGE_SYNC_INTERVAL_MS", 5000);
    this.timer = setInterval(() => {
      void this.processNext().catch(() => {
        this.logger.warn("Knowledge sync worker iteration failed; the next interval will retry");
      });
    }, intervalMs);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async processEventById(eventId: string): Promise<void> {
    await this.processClaimed(eventId);
  }

  async processNext(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.processClaimed();
    } finally {
      this.running = false;
    }
  }

  private async processClaimed(eventId?: string): Promise<void> {
    const claimed = await this.repository.claimSyncEvent(eventId);
    if (!claimed) return;
    try {
      const text = await this.storage.getTextObject(claimed.normalizedObjectKey);
      await this.syncService.process({ ...claimed, text });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "knowledge sync failed";
      await this.repository.markProcessingError({ ...claimed, text: "" }, reason.slice(0, 1000));
      this.logger.warn(`Knowledge sync event ${claimed.eventId} failed`);
    }
  }
}
