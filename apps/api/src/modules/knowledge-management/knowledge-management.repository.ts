import type {
  KnowledgeAclEffect,
  KnowledgeAclEntry,
  KnowledgeAclPermission,
  KnowledgeAclPrincipalType,
  KnowledgeAdminOverview,
  KnowledgeDocumentStatus,
  KnowledgeDocumentSummary,
  KnowledgeSpaceStatus,
  KnowledgeSpaceSummary,
  KnowledgeSpaceVisibility,
} from "@enterprise-qa/contracts";

import type { DocumentSyncEvent, DocumentSyncRepository } from "../knowledge-sync/sag-document-sync.service.js";

export interface KnowledgeAdminActor {
  organizationId: string;
  userId: string;
}

export interface ManagedKnowledgeSpace {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  description: string | null;
  departmentId: string | null;
  visibility: KnowledgeSpaceVisibility;
  status: KnowledgeSpaceStatus;
  sagSourceId: string | null;
}

export interface CreateKnowledgeSpaceRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  departmentId: string | null;
  visibility: KnowledgeSpaceVisibility;
}

export interface UpdateKnowledgeSpaceRecord {
  name: string;
  description: string | null;
  departmentId: string | null;
  visibility: KnowledgeSpaceVisibility;
  status: KnowledgeSpaceStatus;
}

export interface CreateKnowledgeDocumentRecord {
  documentId: string;
  versionId: string;
  eventId: string;
  spaceId: string;
  title: string;
  classification: "PUBLIC" | "INTERNAL" | "CONFIDENTIAL";
  originalFilename: string;
  mediaType: string;
  byteSize: number;
  contentSha256: string;
  objectKey: string;
  normalizedObjectKey: string;
}

export interface ManagedKnowledgeDocument {
  id: string;
  organizationId: string;
  spaceId: string;
  sourceId: string | null;
  sagDocumentId: string | null;
  status: KnowledgeDocumentStatus;
  objectKey: string;
  normalizedObjectKey: string;
  eventId: string | null;
}

export interface ClaimedDocumentSyncEvent extends Omit<DocumentSyncEvent, "text"> {
  normalizedObjectKey: string;
}

export interface ReplaceAclEntryRecord {
  principalType: KnowledgeAclPrincipalType;
  principalId: string | null;
  permission: KnowledgeAclPermission;
  effect: KnowledgeAclEffect;
}

export abstract class KnowledgeManagementRepository implements DocumentSyncRepository {
  abstract resolveAdminActor(oidcSubject: string): Promise<KnowledgeAdminActor | null>;
  abstract getOverview(actor: KnowledgeAdminActor): Promise<KnowledgeAdminOverview>;
  abstract getSpaceSummary(actor: KnowledgeAdminActor, spaceId: string): Promise<KnowledgeSpaceSummary | null>;
  abstract getManagedSpace(actor: KnowledgeAdminActor, spaceId: string): Promise<ManagedKnowledgeSpace | null>;
  abstract createSpace(actor: KnowledgeAdminActor, record: CreateKnowledgeSpaceRecord): Promise<KnowledgeSpaceSummary>;
  abstract updateSpace(actor: KnowledgeAdminActor, spaceId: string, record: UpdateKnowledgeSpaceRecord): Promise<KnowledgeSpaceSummary>;
  abstract markSpaceProvisioned(actor: KnowledgeAdminActor, spaceId: string, sourceId: string): Promise<void>;
  abstract markSpaceProvisionFailed(actor: KnowledgeAdminActor, spaceId: string, reason: string): Promise<void>;
  abstract listDocuments(actor: KnowledgeAdminActor, spaceId: string): Promise<KnowledgeDocumentSummary[]>;
  abstract getDocumentSummary(actor: KnowledgeAdminActor, documentId: string): Promise<KnowledgeDocumentSummary | null>;
  abstract getManagedDocument(actor: KnowledgeAdminActor, documentId: string): Promise<ManagedKnowledgeDocument | null>;
  abstract createDocument(actor: KnowledgeAdminActor, record: CreateKnowledgeDocumentRecord): Promise<void>;
  abstract resetDocumentForRetry(actor: KnowledgeAdminActor, documentId: string): Promise<string>;
  abstract markDocumentArchived(actor: KnowledgeAdminActor, documentId: string): Promise<void>;
  abstract clearDocumentRemoteId(actor: KnowledgeAdminActor, documentId: string): Promise<void>;
  abstract markDocumentDeleted(actor: KnowledgeAdminActor, documentId: string): Promise<void>;
  abstract listAcl(actor: KnowledgeAdminActor, spaceId: string): Promise<KnowledgeAclEntry[]>;
  abstract replaceAcl(actor: KnowledgeAdminActor, spaceId: string, entries: readonly ReplaceAclEntryRecord[]): Promise<KnowledgeAclEntry[]>;
  abstract claimSyncEvent(eventId?: string): Promise<ClaimedDocumentSyncEvent | null>;
  abstract markProcessingError(event: DocumentSyncEvent, reason: string): Promise<void>;
  abstract markRemoteAccepted(event: DocumentSyncEvent, sagDocumentId: string): Promise<boolean>;
  abstract markReady(event: DocumentSyncEvent, sagDocumentId: string): Promise<void>;
  abstract markFailed(event: DocumentSyncEvent, reason: string): Promise<void>;
  abstract scheduleStatusPoll(event: DocumentSyncEvent, sagDocumentId: string): Promise<void>;
}
