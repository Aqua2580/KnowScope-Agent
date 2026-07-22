import type { SagClient, SagDocument } from "../agent/sag.client.js";

export interface DocumentSyncEvent {
  eventId: string;
  organizationId: string;
  documentId: string;
  versionId: string;
  sourceId: string;
  contentSha256: string;
  title: string;
  text: string;
  sagDocumentId?: string | null;
}

export interface DocumentSyncRepository {
  markRemoteAccepted(event: DocumentSyncEvent, sagDocumentId: string): Promise<boolean>;
  markReady(event: DocumentSyncEvent, sagDocumentId: string): Promise<void>;
  markFailed(event: DocumentSyncEvent, reason: string): Promise<void>;
  scheduleStatusPoll(event: DocumentSyncEvent, sagDocumentId: string): Promise<void>;
}

export function buildSagRemoteTitle(event: DocumentSyncEvent): string {
  const safeTitle = event.title
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  const version = event.versionId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40);
  return `${safeTitle || "Enterprise document"}__eq_${version}_${event.contentSha256.slice(0, 12)}`;
}

/**
 * Drives one durable outbox event through SAG's asynchronous ingest lifecycle.
 *
 * The deterministic remote filename closes the common crash window where SAG
 * accepted an ingest but the local transaction did not persist its document id.
 */
export class SagDocumentSyncService {
  constructor(
    private readonly sagClient: SagClient,
    private readonly repository: DocumentSyncRepository,
  ) {}

  async process(event: DocumentSyncEvent, signal?: AbortSignal): Promise<void> {
    let document: SagDocument;

    if (event.sagDocumentId) {
      document = await this.sagClient.getDocument(event.sourceId, event.sagDocumentId, signal);
    } else {
      const remoteTitle = buildSagRemoteTitle(event);
      const expectedFilename = `${remoteTitle}.md`;
      const existing = (await this.sagClient.listDocuments(event.sourceId, signal)).find(
        (candidate) => candidate.filename === expectedFilename,
      );
      document =
        existing ??
        (await this.sagClient.ingestText({
          signal,
          sourceId: event.sourceId,
          text: event.text,
          title: remoteTitle,
        }));
      const accepted = await this.repository.markRemoteAccepted(event, document.id);
      if (!accepted) {
        await this.sagClient.deleteDocument(event.sourceId, document.id, signal);
        return;
      }
    }

    await this.persistStatus(event, document);
  }

  private async persistStatus(event: DocumentSyncEvent, document: SagDocument): Promise<void> {
    switch (document.status) {
      case "ready":
        await this.repository.markReady(event, document.id);
        return;
      case "failed":
        await this.repository.markFailed(event, document.error ?? "SAG document processing failed");
        return;
      case "extracting":
      case "loading":
      case "paused":
      case "pending":
        await this.repository.scheduleStatusPoll(event, document.id);
        return;
    }
  }
}
