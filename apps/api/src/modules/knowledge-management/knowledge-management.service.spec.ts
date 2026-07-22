import { ForbiddenException } from "@nestjs/common";
import type {
  KnowledgeDocumentSummary,
  KnowledgeSpaceSummary,
} from "@enterprise-qa/contracts";

import type { SagClient } from "../agent/sag.client.js";
import { KnowledgeManagementRepository } from "./knowledge-management.repository.js";
import { KnowledgeManagementService } from "./knowledge-management.service.js";
import type { KnowledgeSyncCoordinator } from "./knowledge-sync.coordinator.js";
import { KnowledgeObjectStorage } from "./object-storage.service.js";
import { KnowledgeTextExtractionService } from "./text-extraction.service.js";

const actor = { organizationId: "organization-1", userId: "user-admin" };
const spaceSummary: KnowledgeSpaceSummary = {
  code: "hr-policy",
  departmentId: null,
  departmentName: null,
  description: "HR policies",
  documentCount: 0,
  failedDocumentCount: 0,
  id: "10000000-0000-4000-8000-000000000001",
  name: "HR Policy",
  readyDocumentCount: 0,
  sagProvisioned: true,
  status: "ACTIVE",
  updatedAt: "2026-07-22T00:00:00.000Z",
  visibility: "RESTRICTED",
};
const documentSummary: KnowledgeDocumentSummary = {
  byteSize: 20,
  classification: "INTERNAL",
  createdAt: "2026-07-22T00:00:00.000Z",
  id: "20000000-0000-4000-8000-000000000001",
  lastError: null,
  mediaType: "text/markdown",
  sagDocumentId: null,
  spaceId: spaceSummary.id,
  status: "PROCESSING",
  title: "Leave policy",
  updatedAt: "2026-07-22T00:00:00.000Z",
  versionNumber: 1,
};

function setup() {
  const repository = {
    clearDocumentRemoteId: vi.fn(),
    createDocument: vi.fn(),
    createSpace: vi.fn().mockResolvedValue(spaceSummary),
    getDocumentSummary: vi.fn().mockResolvedValue(documentSummary),
    getManagedDocument: vi.fn(),
    getManagedSpace: vi.fn().mockResolvedValue({
      code: spaceSummary.code,
      departmentId: null,
      description: spaceSummary.description,
      id: spaceSummary.id,
      name: spaceSummary.name,
      organizationId: actor.organizationId,
      sagSourceId: "source-1",
      status: "ACTIVE",
      visibility: "RESTRICTED",
    }),
    getOverview: vi.fn(),
    getSpaceSummary: vi.fn().mockResolvedValue(spaceSummary),
    markDocumentArchived: vi.fn(),
    markDocumentDeleted: vi.fn(),
    markSpaceProvisioned: vi.fn(),
    markSpaceProvisionFailed: vi.fn(),
    replaceAcl: vi.fn(),
    resolveAdminActor: vi.fn().mockResolvedValue(actor),
  } as unknown as KnowledgeManagementRepository;
  const storage = {
    deleteObject: vi.fn(),
    getTextObject: vi.fn(),
    putObject: vi.fn(),
  } as unknown as KnowledgeObjectStorage;
  const sagClient = {
    createSource: vi.fn(),
    deleteDocument: vi.fn(),
  } as unknown as SagClient;
  const sync = {
    processEventById: vi.fn(),
  } as unknown as KnowledgeSyncCoordinator;
  const service = new KnowledgeManagementService(
    repository,
    storage,
    new KnowledgeTextExtractionService(),
    sagClient,
    sync,
  );
  return { repository, sagClient, service, storage, sync };
}

describe("KnowledgeManagementService", () => {
  it("requires an active MySQL application administrator", async () => {
    const { repository, service } = setup();
    vi.mocked(repository.resolveAdminActor).mockResolvedValue(null);

    await expect(service.overview("employee-subject")).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("keeps local space metadata and records a retryable SAG provisioning failure", async () => {
    const { repository, sagClient, service } = setup();
    vi.mocked(repository.getManagedSpace).mockResolvedValue({
      code: spaceSummary.code,
      departmentId: null,
      description: spaceSummary.description,
      id: spaceSummary.id,
      name: spaceSummary.name,
      organizationId: actor.organizationId,
      sagSourceId: null,
      status: "ACTIVE",
      visibility: "RESTRICTED",
    });
    vi.mocked(sagClient.createSource).mockRejectedValue(new Error("SAG unavailable"));

    await service.createSpace("admin-subject", {
      code: "hr-policy",
      name: "HR Policy",
      visibility: "RESTRICTED",
    });

    expect(repository.createSpace).toHaveBeenCalled();
    expect(repository.markSpaceProvisionFailed).toHaveBeenCalledWith(
      actor,
      spaceSummary.id,
      "SAG unavailable",
    );
  });

  it("stores original and normalized objects before creating the durable outbox record", async () => {
    const { repository, service, storage, sync } = setup();

    await service.uploadDocument(
      "admin-subject",
      spaceSummary.id,
      { classification: "INTERNAL", title: "Leave policy" },
      {
        buffer: Buffer.from("# Leave\nTen days."),
        mimetype: "text/markdown",
        originalname: "leave.md",
        size: 20,
      },
    );

    expect(storage.putObject).toHaveBeenCalledTimes(2);
    expect(repository.createDocument).toHaveBeenCalledWith(
      actor,
      expect.objectContaining({
        contentSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
        normalizedObjectKey: expect.stringContaining("/normalized/content.md"),
        originalFilename: "leave.md",
      }),
    );
    expect(sync.processEventById).toHaveBeenCalledOnce();
  });

  it("archives locally before deleting the remote SAG document", async () => {
    const { repository, sagClient, service } = setup();
    vi.mocked(repository.getManagedDocument).mockResolvedValue({
      eventId: "event-1",
      id: documentSummary.id,
      normalizedObjectKey: "normalized.md",
      objectKey: "original.md",
      organizationId: actor.organizationId,
      sagDocumentId: "sag-document-1",
      sourceId: "source-1",
      spaceId: spaceSummary.id,
      status: "READY",
    });
    vi.mocked(repository.getDocumentSummary).mockResolvedValue({
      ...documentSummary,
      status: "ARCHIVED",
    });

    await service.archiveDocument("admin-subject", documentSummary.id);

    expect(repository.markDocumentArchived).toHaveBeenCalledBefore(
      vi.mocked(sagClient.deleteDocument),
    );
    expect(repository.clearDocumentRemoteId).toHaveBeenCalledAfter(
      vi.mocked(sagClient.deleteDocument),
    );
  });
});
