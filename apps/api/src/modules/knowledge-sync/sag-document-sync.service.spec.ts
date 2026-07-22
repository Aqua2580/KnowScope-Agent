import type { SagClient, SagDocument } from "../agent/sag.client.js";
import {
  buildSagRemoteTitle,
  type DocumentSyncEvent,
  type DocumentSyncRepository,
  SagDocumentSyncService,
} from "./sag-document-sync.service.js";

const event: DocumentSyncEvent = {
  contentSha256: "a".repeat(64),
  documentId: "document-1",
  eventId: "event-1",
  organizationId: "organization-1",
  sourceId: "source-hr",
  text: "Annual leave is ten days.",
  title: "HR / Leave policy",
  versionId: "version-1",
};

function document(overrides: Partial<SagDocument> = {}): SagDocument {
  return {
    chunk_count: 0,
    content_type: "text/markdown",
    created_at: "2026-07-22T00:00:00Z",
    error: null,
    event_count: 0,
    filename: `${buildSagRemoteTitle(event)}.md`,
    id: "sag-document-1",
    progress: 10,
    size_bytes: 100,
    source_id: event.sourceId,
    status: "pending",
    token_usage: 0,
    updated_at: "2026-07-22T00:00:00Z",
    ...overrides,
  };
}

function setup(existingDocuments: SagDocument[] = []) {
  const client = {
    deleteDocument: vi.fn(),
    getDocument: vi.fn(),
    ingestText: vi.fn(),
    listDocuments: vi.fn().mockResolvedValue(existingDocuments),
  } as unknown as SagClient;
  const repository = {
    markFailed: vi.fn(),
    markReady: vi.fn(),
    markRemoteAccepted: vi.fn().mockResolvedValue(true),
    scheduleStatusPoll: vi.fn(),
  } satisfies DocumentSyncRepository;
  return { client, repository, service: new SagDocumentSyncService(client, repository) };
}

describe("SagDocumentSyncService", () => {
  it("recovers an accepted ingest by deterministic filename instead of duplicating it", async () => {
    const existing = document({ status: "ready" });
    const { client, repository, service } = setup([existing]);

    await service.process(event);

    expect(client.ingestText).not.toHaveBeenCalled();
    expect(repository.markRemoteAccepted).toHaveBeenCalledWith(event, existing.id);
    expect(repository.markReady).toHaveBeenCalledWith(event, existing.id);
  });

  it("ingests a new document and schedules status polling", async () => {
    const accepted = document({ status: "extracting" });
    const { client, repository, service } = setup();
    vi.mocked(client.ingestText).mockResolvedValue(accepted);

    await service.process(event);

    expect(client.ingestText).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceId: event.sourceId,
        title: buildSagRemoteTitle(event),
      }),
    );
    expect(repository.markRemoteAccepted).toHaveBeenCalledWith(event, accepted.id);
    expect(repository.scheduleStatusPoll).toHaveBeenCalledWith(event, accepted.id);
  });

  it("marks an asynchronous SAG failure without retrying it as ready", async () => {
    const { client, repository, service } = setup();
    vi.mocked(client.getDocument).mockResolvedValue(
      document({ error: "embedding endpoint rejected the request", status: "failed" }),
    );

    await service.process({ ...event, sagDocumentId: "sag-document-1" });

    expect(repository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: event.eventId }),
      "embedding endpoint rejected the request",
    );
    expect(repository.markReady).not.toHaveBeenCalled();
  });

  it("removes a remote document when the local document was archived during ingest", async () => {
    const accepted = document({ status: "extracting" });
    const { client, repository, service } = setup();
    vi.mocked(client.ingestText).mockResolvedValue(accepted);
    vi.mocked(repository.markRemoteAccepted).mockResolvedValue(false);

    await service.process(event);

    expect(client.deleteDocument).toHaveBeenCalledWith(event.sourceId, accepted.id, undefined);
    expect(repository.scheduleStatusPoll).not.toHaveBeenCalled();
  });
});
