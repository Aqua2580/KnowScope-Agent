import { randomUUID } from "node:crypto";

import { BadRequestException, ConflictException, Injectable, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type {
  KnowledgeAclEntry,
  KnowledgeAdminOverview,
  KnowledgeDocumentSummary,
  KnowledgePrincipalOption,
  KnowledgeSpaceSummary,
} from "@enterprise-qa/contracts";
import {
  createPool,
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";

import type { DocumentSyncEvent } from "../knowledge-sync/sag-document-sync.service.js";
import {
  KnowledgeManagementRepository,
  type ClaimedDocumentSyncEvent,
  type CreateKnowledgeDocumentRecord,
  type CreateKnowledgeSpaceRecord,
  type KnowledgeAdminActor,
  type ManagedKnowledgeDocument,
  type ManagedKnowledgeSpace,
  type ReplaceAclEntryRecord,
  type UpdateKnowledgeSpaceRecord,
} from "./knowledge-management.repository.js";

interface ActorRow extends RowDataPacket {
  organization_id: string;
  user_id: string;
}

interface SpaceSummaryRow extends RowDataPacket {
  id: string;
  code: string;
  name: string;
  description: string | null;
  department_id: string | null;
  department_name: string | null;
  visibility: "PUBLIC" | "RESTRICTED";
  status: "ACTIVE" | "ARCHIVED";
  sag_source_id: string | null;
  document_count: number | string;
  ready_document_count: number | string;
  failed_document_count: number | string;
  updated_at: Date | string;
}

interface ManagedSpaceRow extends RowDataPacket {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  description: string | null;
  owner_department_id: string | null;
  visibility: "PUBLIC" | "RESTRICTED";
  status: "ACTIVE" | "ARCHIVED";
  sag_source_id: string | null;
}

interface PrincipalRow extends RowDataPacket {
  id: string;
  name: string;
}

interface DocumentRow extends RowDataPacket {
  id: string;
  space_id: string;
  title: string;
  classification: "PUBLIC" | "INTERNAL" | "CONFIDENTIAL";
  status: KnowledgeDocumentSummary["status"];
  media_type: string;
  byte_size: number | string;
  version_number: number | string;
  sag_document_id: string | null;
  last_error: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ManagedDocumentRow extends RowDataPacket {
  id: string;
  organization_id: string;
  space_id: string;
  sag_source_id: string | null;
  sag_document_id: string | null;
  status: ManagedKnowledgeDocument["status"];
  object_key: string;
  normalized_object_key: string;
  event_id: string | null;
}

interface AclRow extends RowDataPacket {
  id: string;
  principal_type: KnowledgeAclEntry["principalType"];
  principal_id: string | null;
  principal_name: string;
  permission: KnowledgeAclEntry["permission"];
  effect: KnowledgeAclEntry["effect"];
}

interface SyncEventRow extends RowDataPacket {
  event_id: string;
  organization_id: string;
  document_id: string;
  version_id: string;
  source_id: string;
  content_sha256: string;
  title: string;
  normalized_object_key: string;
  sag_document_id: string | null;
}

interface EventIdRow extends RowDataPacket {
  id: string;
}

interface StatusRow extends RowDataPacket {
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
}

@Injectable()
export class MysqlKnowledgeManagementRepository
  extends KnowledgeManagementRepository
  implements OnModuleDestroy
{
  private readonly pool: Pool;

  constructor(config: ConfigService) {
    super();
    this.pool = createPool({
      enableKeepAlive: true,
      maxIdle: 4,
      queueLimit: 0,
      uri: config.getOrThrow<string>("DATABASE_URL"),
      waitForConnections: true,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async resolveAdminActor(oidcSubject: string): Promise<KnowledgeAdminActor | null> {
    const [rows] = await this.pool.execute<ActorRow[]>(
      `SELECT DISTINCT u.id AS user_id, u.organization_id
         FROM users u
         JOIN organizations o ON o.id = u.organization_id AND o.status = 'ACTIVE'
         JOIN user_roles ur ON ur.user_id = u.id
         JOIN roles r ON r.id = ur.role_id AND r.organization_id = u.organization_id
        WHERE u.oidc_subject = ?
          AND u.status = 'ACTIVE'
          AND r.code IN ('system_admin', 'knowledge_admin')
        LIMIT 1`,
      [oidcSubject],
    );
    const row = rows[0];
    return row ? { organizationId: row.organization_id, userId: row.user_id } : null;
  }

  async getOverview(actor: KnowledgeAdminActor): Promise<KnowledgeAdminOverview> {
    const spaces = await this.querySpaceSummaries(actor);
    const [departmentRows] = await this.pool.execute<PrincipalRow[]>(
      `SELECT id, name
         FROM departments
        WHERE organization_id = ? AND status = 'ACTIVE'
        ORDER BY name`,
      [actor.organizationId],
    );
    const [roleRows] = await this.pool.execute<PrincipalRow[]>(
      `SELECT id, name
         FROM roles
        WHERE organization_id = ?
        ORDER BY name`,
      [actor.organizationId],
    );
    const departments: KnowledgePrincipalOption[] = departmentRows.map((row) => ({
      id: row.id,
      name: row.name,
    }));
    const roles: KnowledgePrincipalOption[] = roleRows.map((row) => ({ id: row.id, name: row.name }));
    return {
      departments,
      metrics: {
        activeSpaces: spaces.filter((space) => space.status === "ACTIVE").length,
        failedDocuments: spaces.reduce((sum, space) => sum + space.failedDocumentCount, 0),
        processingDocuments: spaces.reduce(
          (sum, space) =>
            sum + space.documentCount - space.readyDocumentCount - space.failedDocumentCount,
          0,
        ),
        readyDocuments: spaces.reduce((sum, space) => sum + space.readyDocumentCount, 0),
        totalDocuments: spaces.reduce((sum, space) => sum + space.documentCount, 0),
      },
      roles,
      spaces,
    };
  }

  async getSpaceSummary(
    actor: KnowledgeAdminActor,
    spaceId: string,
  ): Promise<KnowledgeSpaceSummary | null> {
    return (await this.querySpaceSummaries(actor, spaceId))[0] ?? null;
  }

  async getManagedSpace(
    actor: KnowledgeAdminActor,
    spaceId: string,
  ): Promise<ManagedKnowledgeSpace | null> {
    const [rows] = await this.pool.execute<ManagedSpaceRow[]>(
      `SELECT id, organization_id, code, name, description, owner_department_id,
              visibility, status, sag_source_id
         FROM knowledge_spaces
        WHERE id = ? AND organization_id = ?
        LIMIT 1`,
      [spaceId, actor.organizationId],
    );
    const row = rows[0];
    return row
      ? {
          code: row.code,
          departmentId: row.owner_department_id,
          description: row.description,
          id: row.id,
          name: row.name,
          organizationId: row.organization_id,
          sagSourceId: row.sag_source_id,
          status: row.status,
          visibility: row.visibility,
        }
      : null;
  }

  async createSpace(
    actor: KnowledgeAdminActor,
    record: CreateKnowledgeSpaceRecord,
  ): Promise<KnowledgeSpaceSummary> {
    await this.assertDepartment(actor.organizationId, record.departmentId);
    try {
      await this.pool.execute<ResultSetHeader>(
        `INSERT INTO knowledge_spaces
          (id, organization_id, owner_department_id, code, name, description, visibility)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          actor.organizationId,
          record.departmentId,
          record.code,
          record.name,
          record.description,
          record.visibility,
        ],
      );
    } catch (error) {
      if (this.isDuplicate(error)) throw new ConflictException("知识空间编码已存在");
      throw error;
    }
    return (await this.getSpaceSummary(actor, record.id))!;
  }

  async updateSpace(
    actor: KnowledgeAdminActor,
    spaceId: string,
    record: UpdateKnowledgeSpaceRecord,
  ): Promise<KnowledgeSpaceSummary> {
    await this.assertDepartment(actor.organizationId, record.departmentId);
    const [result] = await this.pool.execute<ResultSetHeader>(
      `UPDATE knowledge_spaces
          SET owner_department_id = ?, name = ?, description = ?, visibility = ?, status = ?,
              acl_version = acl_version + 1
        WHERE id = ? AND organization_id = ?`,
      [
        record.departmentId,
        record.name,
        record.description,
        record.visibility,
        record.status,
        spaceId,
        actor.organizationId,
      ],
    );
    if (!result.affectedRows) throw new ConflictException("知识空间不存在或不属于当前企业");
    return (await this.getSpaceSummary(actor, spaceId))!;
  }

  async markSpaceProvisioned(
    actor: KnowledgeAdminActor,
    spaceId: string,
    sourceId: string,
  ): Promise<void> {
    await this.pool.execute(
      `UPDATE knowledge_spaces
          SET sag_source_id = ?, provision_status = 'READY', provision_error = NULL
        WHERE id = ? AND organization_id = ?`,
      [sourceId, spaceId, actor.organizationId],
    );
  }

  async markSpaceProvisionFailed(
    actor: KnowledgeAdminActor,
    spaceId: string,
    reason: string,
  ): Promise<void> {
    await this.pool.execute(
      `UPDATE knowledge_spaces
          SET provision_status = 'FAILED', provision_error = ?
        WHERE id = ? AND organization_id = ?`,
      [reason, spaceId, actor.organizationId],
    );
  }

  async listDocuments(
    actor: KnowledgeAdminActor,
    spaceId: string,
  ): Promise<KnowledgeDocumentSummary[]> {
    const [rows] = await this.pool.execute<DocumentRow[]>(this.documentSummarySql("d.space_id = ?"), [
      actor.organizationId,
      spaceId,
    ]);
    return rows.map((row) => this.mapDocument(row));
  }

  async getDocumentSummary(
    actor: KnowledgeAdminActor,
    documentId: string,
  ): Promise<KnowledgeDocumentSummary | null> {
    const [rows] = await this.pool.execute<DocumentRow[]>(this.documentSummarySql("d.id = ?"), [
      actor.organizationId,
      documentId,
    ]);
    return rows[0] ? this.mapDocument(rows[0]) : null;
  }

  async getManagedDocument(
    actor: KnowledgeAdminActor,
    documentId: string,
  ): Promise<ManagedKnowledgeDocument | null> {
    const [rows] = await this.pool.execute<ManagedDocumentRow[]>(
      `SELECT d.id, d.organization_id, d.space_id, d.sag_document_id, d.status,
              s.sag_source_id, v.object_key, v.normalized_object_key,
              (SELECT o.id FROM outbox_events o
                WHERE o.aggregate_type = 'DOCUMENT' AND o.aggregate_id = d.id
                  AND o.event_type = 'DOCUMENT_UPSERT'
                ORDER BY o.created_at DESC LIMIT 1) AS event_id
         FROM documents d
         JOIN knowledge_spaces s ON s.id = d.space_id AND s.organization_id = d.organization_id
         JOIN document_versions v ON v.id = d.active_version_id
        WHERE d.id = ? AND d.organization_id = ? AND d.status <> 'DELETED'
        LIMIT 1`,
      [documentId, actor.organizationId],
    );
    const row = rows[0];
    return row
      ? {
          eventId: row.event_id,
          id: row.id,
          normalizedObjectKey: row.normalized_object_key,
          objectKey: row.object_key,
          organizationId: row.organization_id,
          sagDocumentId: row.sag_document_id,
          sourceId: row.sag_source_id,
          spaceId: row.space_id,
          status: row.status,
        }
      : null;
  }

  async createDocument(
    actor: KnowledgeAdminActor,
    record: CreateKnowledgeDocumentRecord,
  ): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [spaces] = await connection.execute<RowDataPacket[]>(
        `SELECT id FROM knowledge_spaces
          WHERE id = ? AND organization_id = ? AND status = 'ACTIVE'
          FOR UPDATE`,
        [record.spaceId, actor.organizationId],
      );
      if (!spaces[0]) throw new ConflictException("知识空间不存在或已归档");
      await connection.execute(
        `INSERT INTO documents
          (id, organization_id, space_id, title, classification, status, created_by)
         VALUES (?, ?, ?, ?, ?, 'PROCESSING', ?)`,
        [
          record.documentId,
          actor.organizationId,
          record.spaceId,
          record.title,
          record.classification,
          actor.userId,
        ],
      );
      await connection.execute(
        `INSERT INTO document_versions
          (id, document_id, version_number, original_filename, object_key,
           normalized_object_key, content_sha256, media_type, byte_size, status, created_by)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, 'UPLOADED', ?)`,
        [
          record.versionId,
          record.documentId,
          record.originalFilename,
          record.objectKey,
          record.normalizedObjectKey,
          record.contentSha256,
          record.mediaType,
          record.byteSize,
          actor.userId,
        ],
      );
      await connection.execute(`UPDATE documents SET active_version_id = ? WHERE id = ?`, [
        record.versionId,
        record.documentId,
      ]);
      await connection.execute(
        `INSERT INTO outbox_events
          (id, organization_id, aggregate_type, aggregate_id, event_type, dedupe_key, payload)
         VALUES (?, ?, 'DOCUMENT', ?, 'DOCUMENT_UPSERT', ?, JSON_OBJECT('versionId', ?))`,
        [
          record.eventId,
          actor.organizationId,
          record.documentId,
          `document:${record.documentId}:version:${record.versionId}:upsert`,
          record.versionId,
        ],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      if (this.isDuplicate(error)) throw new ConflictException("相同文档版本已经存在");
      throw error;
    } finally {
      connection.release();
    }
  }

  async resetDocumentForRetry(actor: KnowledgeAdminActor, documentId: string): Promise<string> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [events] = await connection.execute<EventIdRow[]>(
        `SELECT o.id
           FROM outbox_events o
           JOIN documents d ON d.id = o.aggregate_id AND d.organization_id = o.organization_id
          WHERE o.aggregate_type = 'DOCUMENT' AND o.event_type = 'DOCUMENT_UPSERT'
            AND d.id = ? AND d.organization_id = ?
          ORDER BY o.created_at DESC
          LIMIT 1 FOR UPDATE`,
        [documentId, actor.organizationId],
      );
      const event = events[0];
      if (!event) throw new ConflictException("文档没有可重试的索引事件");
      await connection.execute(
        `UPDATE documents
            SET status = 'PROCESSING', sag_document_id = NULL, deleted_at = NULL
          WHERE id = ? AND organization_id = ?`,
        [documentId, actor.organizationId],
      );
      await connection.execute(
        `UPDATE document_versions v
           JOIN documents d ON d.active_version_id = v.id
            SET v.status = 'UPLOADED'
          WHERE d.id = ? AND d.organization_id = ?`,
        [documentId, actor.organizationId],
      );
      await connection.execute(
        `UPDATE outbox_events
            SET status = 'PENDING', attempt_count = 0, next_attempt_at = CURRENT_TIMESTAMP(3),
                last_error = NULL, processed_at = NULL
          WHERE id = ?`,
        [event.id],
      );
      await connection.commit();
      return event.id;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async markDocumentArchived(actor: KnowledgeAdminActor, documentId: string): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        `UPDATE outbox_events
            SET status = 'COMPLETED', processed_at = CURRENT_TIMESTAMP(3)
          WHERE aggregate_type = 'DOCUMENT' AND aggregate_id = ? AND organization_id = ?
            AND event_type = 'DOCUMENT_UPSERT'`,
        [documentId, actor.organizationId],
      );
      await connection.execute(
        `UPDATE documents
            SET status = 'ARCHIVED'
          WHERE id = ? AND organization_id = ? AND status <> 'DELETED'`,
        [documentId, actor.organizationId],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async clearDocumentRemoteId(actor: KnowledgeAdminActor, documentId: string): Promise<void> {
    await this.pool.execute(
      `UPDATE documents SET sag_document_id = NULL WHERE id = ? AND organization_id = ?`,
      [documentId, actor.organizationId],
    );
  }

  async markDocumentDeleted(actor: KnowledgeAdminActor, documentId: string): Promise<void> {
    await this.pool.execute(
      `UPDATE documents
          SET status = 'DELETED', sag_document_id = NULL, deleted_at = CURRENT_TIMESTAMP(3)
        WHERE id = ? AND organization_id = ?`,
      [documentId, actor.organizationId],
    );
  }

  async listAcl(actor: KnowledgeAdminActor, spaceId: string): Promise<KnowledgeAclEntry[]> {
    const [rows] = await this.pool.execute<AclRow[]>(
      `SELECT a.id, a.principal_type, a.principal_id, a.permission, a.effect,
              CASE a.principal_type
                WHEN 'ALL_EMPLOYEES' THEN '全体员工'
                WHEN 'DEPARTMENT' THEN COALESCE(d.name, '未知部门')
                WHEN 'ROLE' THEN COALESCE(r.name, '未知角色')
                WHEN 'USER' THEN COALESCE(u.display_name, '未知用户')
              END AS principal_name
         FROM space_acl_entries a
         JOIN knowledge_spaces s ON s.id = a.space_id AND s.organization_id = ?
         LEFT JOIN departments d ON a.principal_type = 'DEPARTMENT' AND d.id = a.principal_id
         LEFT JOIN roles r ON a.principal_type = 'ROLE' AND r.id = a.principal_id
         LEFT JOIN users u ON a.principal_type = 'USER' AND u.id = a.principal_id
        WHERE a.space_id = ?
        ORDER BY a.created_at, a.id`,
      [actor.organizationId, spaceId],
    );
    return rows.map((row) => ({
      effect: row.effect,
      id: row.id,
      permission: row.permission,
      principalId: row.principal_id,
      principalName: row.principal_name,
      principalType: row.principal_type,
    }));
  }

  async replaceAcl(
    actor: KnowledgeAdminActor,
    spaceId: string,
    entries: readonly ReplaceAclEntryRecord[],
  ): Promise<KnowledgeAclEntry[]> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [spaces] = await connection.execute<RowDataPacket[]>(
        `SELECT id FROM knowledge_spaces WHERE id = ? AND organization_id = ? FOR UPDATE`,
        [spaceId, actor.organizationId],
      );
      if (!spaces[0]) throw new BadRequestException("知识空间不存在");
      for (const entry of entries) await this.assertPrincipal(connection, actor.organizationId, entry);
      await connection.execute(`DELETE FROM space_acl_entries WHERE space_id = ?`, [spaceId]);
      for (const entry of entries) {
        await connection.execute(
          `INSERT INTO space_acl_entries
            (id, space_id, principal_type, principal_id, permission, effect, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            randomUUID(),
            spaceId,
            entry.principalType,
            entry.principalId,
            entry.permission,
            entry.effect,
            actor.userId,
          ],
        );
      }
      await connection.execute(
        `UPDATE knowledge_spaces SET acl_version = acl_version + 1 WHERE id = ?`,
        [spaceId],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    return this.listAcl(actor, spaceId);
  }

  async claimSyncEvent(eventId?: string): Promise<ClaimedDocumentSyncEvent | null> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute<SyncEventRow[]>(
        `SELECT o.id AS event_id, o.organization_id, d.id AS document_id,
                v.id AS version_id, s.sag_source_id AS source_id, v.content_sha256,
                d.title, v.normalized_object_key, d.sag_document_id
           FROM outbox_events o
           JOIN documents d ON d.id = o.aggregate_id AND d.organization_id = o.organization_id
           JOIN document_versions v ON v.id = d.active_version_id
           JOIN knowledge_spaces s ON s.id = d.space_id AND s.organization_id = d.organization_id
          WHERE o.aggregate_type = 'DOCUMENT'
            AND o.event_type = 'DOCUMENT_UPSERT'
            AND o.status = 'PENDING'
            AND o.next_attempt_at <= CURRENT_TIMESTAMP(3)
            AND d.status = 'PROCESSING'
            AND s.status = 'ACTIVE'
            AND s.sag_source_id IS NOT NULL
            AND (? IS NULL OR o.id = ?)
          ORDER BY o.next_attempt_at, o.created_at
          LIMIT 1 FOR UPDATE SKIP LOCKED`,
        [eventId ?? null, eventId ?? null],
      );
      const row = rows[0];
      if (!row) {
        await connection.commit();
        return null;
      }
      await connection.execute(
        `UPDATE outbox_events SET status = 'PROCESSING', attempt_count = attempt_count + 1
          WHERE id = ?`,
        [row.event_id],
      );
      await connection.commit();
      return {
        contentSha256: row.content_sha256,
        documentId: row.document_id,
        eventId: row.event_id,
        normalizedObjectKey: row.normalized_object_key,
        organizationId: row.organization_id,
        sagDocumentId: row.sag_document_id,
        sourceId: row.source_id,
        title: row.title,
        versionId: row.version_id,
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async markRemoteAccepted(event: DocumentSyncEvent, sagDocumentId: string): Promise<boolean> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute<ResultSetHeader>(
        `UPDATE documents SET sag_document_id = ?, status = 'PROCESSING'
          WHERE id = ? AND organization_id = ? AND status = 'PROCESSING'`,
        [sagDocumentId, event.documentId, event.organizationId],
      );
      await connection.execute(
        `UPDATE document_versions SET status = 'INDEXING'
          WHERE id = ? AND document_id = ?`,
        [event.versionId, event.documentId],
      );
      await connection.commit();
      return result.affectedRows > 0;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async markReady(event: DocumentSyncEvent, sagDocumentId: string): Promise<void> {
    await this.finishEvent(event, sagDocumentId, "READY", "READY", "COMPLETED", null);
  }

  async markFailed(event: DocumentSyncEvent, reason: string): Promise<void> {
    await this.finishEvent(event, event.sagDocumentId ?? null, "FAILED", "FAILED", "FAILED", reason);
  }

  async scheduleStatusPoll(event: DocumentSyncEvent, sagDocumentId: string): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        `UPDATE documents SET sag_document_id = ?, status = 'PROCESSING'
          WHERE id = ? AND organization_id = ? AND status = 'PROCESSING'`,
        [sagDocumentId, event.documentId, event.organizationId],
      );
      await connection.execute(
        `UPDATE document_versions SET status = 'INDEXING' WHERE id = ? AND document_id = ?`,
        [event.versionId, event.documentId],
      );
      await connection.execute(
        `UPDATE outbox_events
            SET status = 'PENDING', next_attempt_at = DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL 5 SECOND),
                last_error = NULL
          WHERE id = ? AND organization_id = ? AND status = 'PROCESSING'`,
        [event.eventId, event.organizationId],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async markProcessingError(event: DocumentSyncEvent, reason: string): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        `UPDATE outbox_events
            SET status = IF(attempt_count >= 3, 'FAILED', 'PENDING'),
                next_attempt_at = DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL LEAST(30, POW(2, attempt_count)) SECOND),
                last_error = ?
          WHERE id = ? AND organization_id = ? AND status = 'PROCESSING'`,
        [reason, event.eventId, event.organizationId],
      );
      const [rows] = await connection.execute<StatusRow[]>(
        `SELECT status FROM outbox_events WHERE id = ? AND organization_id = ?`,
        [event.eventId, event.organizationId],
      );
      if (rows[0]?.status === "FAILED") {
        await connection.execute(
          `UPDATE documents SET status = 'FAILED' WHERE id = ? AND organization_id = ?`,
          [event.documentId, event.organizationId],
        );
        await connection.execute(
          `UPDATE document_versions SET status = 'FAILED' WHERE id = ? AND document_id = ?`,
          [event.versionId, event.documentId],
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  private async querySpaceSummaries(
    actor: KnowledgeAdminActor,
    spaceId?: string,
  ): Promise<KnowledgeSpaceSummary[]> {
    const condition = spaceId ? "AND s.id = ?" : "";
    const parameters = spaceId ? [actor.organizationId, spaceId] : [actor.organizationId];
    const [rows] = await this.pool.execute<SpaceSummaryRow[]>(
      `SELECT s.id, s.code, s.name, s.description, s.owner_department_id AS department_id,
              dep.name AS department_name, s.visibility, s.status, s.sag_source_id, s.updated_at,
              COUNT(d.id) AS document_count,
              SUM(CASE WHEN d.status = 'READY' THEN 1 ELSE 0 END) AS ready_document_count,
              SUM(CASE WHEN d.status = 'FAILED' THEN 1 ELSE 0 END) AS failed_document_count
         FROM knowledge_spaces s
         LEFT JOIN departments dep ON dep.id = s.owner_department_id AND dep.organization_id = s.organization_id
         LEFT JOIN documents d ON d.space_id = s.id AND d.organization_id = s.organization_id
                              AND d.status <> 'DELETED'
        WHERE s.organization_id = ? ${condition}
        GROUP BY s.id, s.code, s.name, s.description, s.owner_department_id, dep.name,
                 s.visibility, s.status, s.sag_source_id, s.updated_at
        ORDER BY s.updated_at DESC, s.name`,
      parameters,
    );
    return rows.map((row) => ({
      code: row.code,
      departmentId: row.department_id,
      departmentName: row.department_name,
      description: row.description,
      documentCount: Number(row.document_count),
      failedDocumentCount: Number(row.failed_document_count),
      id: row.id,
      name: row.name,
      readyDocumentCount: Number(row.ready_document_count),
      sagProvisioned: Boolean(row.sag_source_id),
      status: row.status,
      updatedAt: this.toIso(row.updated_at),
      visibility: row.visibility,
    }));
  }

  private documentSummarySql(predicate: string): string {
    return `SELECT d.id, d.space_id, d.title, d.classification, d.status,
                   v.media_type, v.byte_size, v.version_number, d.sag_document_id,
                   d.created_at, d.updated_at,
                   (SELECT o.last_error FROM outbox_events o
                     WHERE o.aggregate_type = 'DOCUMENT' AND o.aggregate_id = d.id
                       AND o.event_type = 'DOCUMENT_UPSERT'
                     ORDER BY o.created_at DESC LIMIT 1) AS last_error
              FROM documents d
              JOIN document_versions v ON v.id = d.active_version_id
             WHERE d.organization_id = ? AND d.status <> 'DELETED' AND ${predicate}
             ORDER BY d.updated_at DESC`;
  }

  private mapDocument(row: DocumentRow): KnowledgeDocumentSummary {
    return {
      byteSize: Number(row.byte_size),
      classification: row.classification,
      createdAt: this.toIso(row.created_at),
      id: row.id,
      lastError: row.last_error,
      mediaType: row.media_type,
      sagDocumentId: row.sag_document_id,
      spaceId: row.space_id,
      status: row.status,
      title: row.title,
      updatedAt: this.toIso(row.updated_at),
      versionNumber: Number(row.version_number),
    };
  }

  private async finishEvent(
    event: DocumentSyncEvent,
    sagDocumentId: string | null,
    documentStatus: "READY" | "FAILED",
    versionStatus: "READY" | "FAILED",
    eventStatus: "COMPLETED" | "FAILED",
    lastError: string | null,
  ): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        `UPDATE documents SET sag_document_id = COALESCE(?, sag_document_id), status = ?
          WHERE id = ? AND organization_id = ? AND status = 'PROCESSING'`,
        [sagDocumentId, documentStatus, event.documentId, event.organizationId],
      );
      await connection.execute(
        `UPDATE document_versions SET status = ? WHERE id = ? AND document_id = ?`,
        [versionStatus, event.versionId, event.documentId],
      );
      await connection.execute(
        `UPDATE outbox_events
            SET status = ?, last_error = ?, processed_at = CURRENT_TIMESTAMP(3)
          WHERE id = ? AND organization_id = ? AND status = 'PROCESSING'`,
        [eventStatus, lastError, event.eventId, event.organizationId],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  private async assertDepartment(organizationId: string, departmentId: string | null): Promise<void> {
    if (!departmentId) return;
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      `SELECT id FROM departments
        WHERE id = ? AND organization_id = ? AND status = 'ACTIVE'
        LIMIT 1`,
      [departmentId, organizationId],
    );
    if (!rows[0]) throw new BadRequestException("所属部门不存在或不属于当前企业");
  }

  private async assertPrincipal(
    connection: PoolConnection,
    organizationId: string,
    entry: ReplaceAclEntryRecord,
  ): Promise<void> {
    if (entry.principalType === "ALL_EMPLOYEES") {
      if (entry.principalId !== null) throw new BadRequestException("全体员工规则不能指定主体 id");
      return;
    }
    const config = {
      DEPARTMENT: { table: "departments", status: "AND status = 'ACTIVE'" },
      ROLE: { table: "roles", status: "" },
      USER: { table: "users", status: "AND status = 'ACTIVE'" },
    }[entry.principalType];
    if (!config || !entry.principalId) throw new BadRequestException("ACL 主体无效");
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT id FROM ${config.table}
        WHERE id = ? AND organization_id = ? ${config.status}
        LIMIT 1`,
      [entry.principalId, organizationId],
    );
    if (!rows[0]) throw new BadRequestException("ACL 主体不存在或不属于当前企业");
  }

  private isDuplicate(error: unknown): boolean {
    return Boolean(error && typeof error === "object" && "code" in error && error.code === "ER_DUP_ENTRY");
  }

  private toIso(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  }
}
