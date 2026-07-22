import { createHash, randomUUID } from "node:crypto";
import path from "node:path";

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  KnowledgeAclEntry,
  KnowledgeAdminOverview,
  KnowledgeDocumentSummary,
  KnowledgeSpaceSummary,
} from "@enterprise-qa/contracts";

import { SagClient } from "../agent/sag.client.js";
import type {
  CreateKnowledgeSpaceDto,
  ReplaceKnowledgeAclDto,
  UpdateKnowledgeSpaceDto,
  UploadKnowledgeDocumentDto,
} from "./knowledge-management.dto.js";
import {
  KnowledgeManagementRepository,
  type KnowledgeAdminActor,
} from "./knowledge-management.repository.js";
import { KnowledgeSyncCoordinator } from "./knowledge-sync.coordinator.js";
import { KnowledgeObjectStorage } from "./object-storage.service.js";
import {
  KnowledgeTextExtractionService,
  type UploadedKnowledgeFile,
} from "./text-extraction.service.js";

@Injectable()
export class KnowledgeManagementService {
  constructor(
    private readonly repository: KnowledgeManagementRepository,
    private readonly storage: KnowledgeObjectStorage,
    private readonly extraction: KnowledgeTextExtractionService,
    private readonly sagClient: SagClient,
    private readonly sync: KnowledgeSyncCoordinator,
  ) {}

  async overview(subject: string): Promise<KnowledgeAdminOverview> {
    return this.repository.getOverview(await this.requireActor(subject));
  }

  async createSpace(subject: string, input: CreateKnowledgeSpaceDto): Promise<KnowledgeSpaceSummary> {
    const actor = await this.requireActor(subject);
    const space = await this.repository.createSpace(actor, {
      code: input.code,
      departmentId: input.departmentId ?? null,
      description: input.description?.trim() || null,
      id: randomUUID(),
      name: input.name.trim(),
      visibility: input.visibility,
    });
    await this.provisionSpace(actor, space.id);
    return (await this.repository.getSpaceSummary(actor, space.id)) ?? space;
  }

  async updateSpace(
    subject: string,
    spaceId: string,
    input: UpdateKnowledgeSpaceDto,
  ): Promise<KnowledgeSpaceSummary> {
    const actor = await this.requireActor(subject);
    const current = await this.requireSpace(actor, spaceId);
    return this.repository.updateSpace(actor, spaceId, {
      departmentId: input.departmentId === undefined ? current.departmentId : input.departmentId,
      description: input.description === undefined ? current.description : input.description?.trim() || null,
      name: input.name?.trim() ?? current.name,
      status: input.status ?? current.status,
      visibility: input.visibility ?? current.visibility,
    });
  }

  async retryProvision(subject: string, spaceId: string): Promise<KnowledgeSpaceSummary> {
    const actor = await this.requireActor(subject);
    await this.provisionSpace(actor, spaceId);
    const summary = await this.repository.getSpaceSummary(actor, spaceId);
    if (!summary) throw new NotFoundException("知识空间不存在");
    return summary;
  }

  async listDocuments(subject: string, spaceId: string): Promise<KnowledgeDocumentSummary[]> {
    const actor = await this.requireActor(subject);
    await this.requireSpace(actor, spaceId);
    return this.repository.listDocuments(actor, spaceId);
  }

  async uploadDocument(
    subject: string,
    spaceId: string,
    input: UploadKnowledgeDocumentDto,
    file: UploadedKnowledgeFile,
  ): Promise<KnowledgeDocumentSummary> {
    const actor = await this.requireActor(subject);
    const space = await this.requireSpace(actor, spaceId);
    if (space.status !== "ACTIVE") throw new ConflictException("归档知识空间不能上传文档");
    if (file.size > 10 * 1024 * 1024) throw new BadRequestException("单个文档不能超过 10 MB");

    const extracted = this.extraction.extract(file);
    const documentId = randomUUID();
    const versionId = randomUUID();
    const eventId = randomUUID();
    const originalFilename = this.safeFilename(file.originalname);
    const prefix = `${actor.organizationId}/${spaceId}/${documentId}/${versionId}`;
    const objectKey = `${prefix}/original/${originalFilename}`;
    const normalizedObjectKey = `${prefix}/normalized/content.md`;
    const title = input.title?.trim() || path.parse(originalFilename).name.slice(0, 500) || "未命名文档";
    const contentSha256 = createHash("sha256").update(file.buffer).digest("hex");
    let originalStored = false;
    let normalizedStored = false;

    try {
      await this.storage.putObject(objectKey, file.buffer, file.mimetype || "application/octet-stream");
      originalStored = true;
      await this.storage.putObject(normalizedObjectKey, extracted.text, "text/markdown; charset=utf-8");
      normalizedStored = true;
      await this.repository.createDocument(actor, {
        byteSize: file.size,
        classification: input.classification ?? "INTERNAL",
        contentSha256,
        documentId,
        eventId,
        mediaType: extracted.mediaType,
        normalizedObjectKey,
        objectKey,
        originalFilename,
        spaceId,
        title,
        versionId,
      });
    } catch (error) {
      if (normalizedStored) await this.storage.deleteObject(normalizedObjectKey).catch(() => undefined);
      if (originalStored) await this.storage.deleteObject(objectKey).catch(() => undefined);
      throw error;
    }

    await this.sync.processEventById(eventId);
    const summary = await this.repository.getDocumentSummary(actor, documentId);
    if (!summary) throw new NotFoundException("文档创建后未找到元数据");
    return summary;
  }

  async retryDocument(subject: string, documentId: string): Promise<KnowledgeDocumentSummary> {
    const actor = await this.requireActor(subject);
    const document = await this.requireDocument(actor, documentId);
    if (!["FAILED", "ARCHIVED"].includes(document.status)) {
      throw new ConflictException("只有失败或已归档文档可以重新索引");
    }
    if (document.sourceId && document.sagDocumentId) {
      await this.sagClient.deleteDocument(document.sourceId, document.sagDocumentId);
    }
    const eventId = await this.repository.resetDocumentForRetry(actor, documentId);
    await this.sync.processEventById(eventId);
    const summary = await this.repository.getDocumentSummary(actor, documentId);
    if (!summary) throw new NotFoundException("文档不存在");
    return summary;
  }

  async archiveDocument(subject: string, documentId: string): Promise<KnowledgeDocumentSummary> {
    const actor = await this.requireActor(subject);
    const document = await this.requireDocument(actor, documentId);
    if (document.status === "DELETED") throw new NotFoundException("文档不存在");
    await this.repository.markDocumentArchived(actor, documentId);
    if (document.sourceId && document.sagDocumentId) {
      await this.sagClient.deleteDocument(document.sourceId, document.sagDocumentId);
      await this.repository.clearDocumentRemoteId(actor, documentId);
    }
    const summary = await this.repository.getDocumentSummary(actor, documentId);
    if (!summary) throw new NotFoundException("文档不存在");
    return summary;
  }

  async deleteDocument(subject: string, documentId: string): Promise<void> {
    const actor = await this.requireActor(subject);
    const document = await this.requireDocument(actor, documentId);
    await this.repository.markDocumentArchived(actor, documentId);
    if (document.sourceId && document.sagDocumentId) {
      await this.sagClient.deleteDocument(document.sourceId, document.sagDocumentId);
    }
    await this.storage.deleteObject(document.objectKey);
    await this.storage.deleteObject(document.normalizedObjectKey);
    await this.repository.markDocumentDeleted(actor, documentId);
  }

  async listAcl(subject: string, spaceId: string): Promise<KnowledgeAclEntry[]> {
    const actor = await this.requireActor(subject);
    await this.requireSpace(actor, spaceId);
    return this.repository.listAcl(actor, spaceId);
  }

  async replaceAcl(
    subject: string,
    spaceId: string,
    input: ReplaceKnowledgeAclDto,
  ): Promise<KnowledgeAclEntry[]> {
    const actor = await this.requireActor(subject);
    await this.requireSpace(actor, spaceId);
    const seen = new Set<string>();
    const entries = input.entries.map((entry) => {
      const principalId = entry.principalType === "ALL_EMPLOYEES" ? null : entry.principalId ?? null;
      if (entry.principalType !== "ALL_EMPLOYEES" && !principalId) {
        throw new BadRequestException("部门、角色和用户授权必须指定主体 id");
      }
      const key = `${entry.principalType}:${principalId ?? "all"}:${entry.permission}:${entry.effect}`;
      if (seen.has(key)) throw new BadRequestException("ACL 中存在重复规则");
      seen.add(key);
      return { ...entry, principalId };
    });
    return this.repository.replaceAcl(actor, spaceId, entries);
  }

  private async provisionSpace(actor: KnowledgeAdminActor, spaceId: string): Promise<void> {
    const space = await this.requireSpace(actor, spaceId);
    if (space.sagSourceId) return;
    try {
      const source = await this.sagClient.createSource({
        description: space.description ?? "",
        name: `${space.name} (${space.code})`,
      });
      await this.repository.markSpaceProvisioned(actor, spaceId, source.id);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "SAG source provisioning failed";
      await this.repository.markSpaceProvisionFailed(actor, spaceId, reason.slice(0, 1000));
    }
  }

  private async requireActor(subject: string): Promise<KnowledgeAdminActor> {
    const actor = await this.repository.resolveAdminActor(subject);
    if (!actor) throw new ForbiddenException("只有系统管理员或知识管理员可以管理知识资产");
    return actor;
  }

  private async requireSpace(actor: KnowledgeAdminActor, spaceId: string) {
    const space = await this.repository.getManagedSpace(actor, spaceId);
    if (!space) throw new NotFoundException("知识空间不存在");
    return space;
  }

  private async requireDocument(actor: KnowledgeAdminActor, documentId: string) {
    const document = await this.repository.getManagedDocument(actor, documentId);
    if (!document) throw new NotFoundException("文档不存在");
    return document;
  }

  private safeFilename(filename: string): string {
    const normalized = filename.normalize("NFKC").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim();
    return (normalized || "document.txt").slice(0, 240);
  }
}
