import { ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { SagClient } from "./sag.client.js";

function config(token = "test-sag-token") {
  return new ConfigService({
    SAG_API_BASE_URL: "http://sag.test/api/v1",
    SAG_API_TOKEN: token,
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    status,
  });
}

const sagDocument = {
  chunk_count: 0,
  content_type: "text/markdown",
  created_at: "2026-07-22T00:00:00Z",
  error: null,
  event_count: 0,
  filename: "policy.md",
  id: "document-1",
  progress: 0,
  size_bytes: 128,
  source_id: "source-hr",
  status: "pending",
  token_usage: 0,
  updated_at: "2026-07-22T00:00:00Z",
};

const sagSource = {
  chunk_count: 0,
  connector_kind: "file_upload",
  created_at: "2026-07-22T00:00:00Z",
  description: "HR policies",
  document_count: 0,
  event_count: 0,
  id: "source-hr",
  name: "HR",
  source_type: "document",
  status: "active",
  updated_at: "2026-07-22T00:00:00Z",
};

describe("SagClient", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("searches only the caller-supplied authorized sources and parses the V2 section contract", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          sections: [
            {
              chunk_id: "chunk-low",
              content: "Engineering evidence",
              heading: "Engineering handbook",
              rank: 1,
              score: 0.7,
              source_id: "source-engineering",
              source_name: "Engineering",
            },
          ],
          stats: {},
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          sections: [
            {
              chunk_id: "chunk-high",
              content: "HR evidence",
              heading: "Leave policy",
              rank: 1,
              score: 0.95,
              source_id: "source-hr",
              source_name: "HR",
            },
          ],
          stats: {},
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const results = await new SagClient(config()).search({
      deniedDocumentIds: [],
      query: "How many leave days?",
      sourceIds: ["source-engineering", "source-hr"],
      strategy: "multi",
      topK: 2,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "http://sag.test/api/v1/sources/source-engineering/search",
      "http://sag.test/api/v1/sources/source-hr/search",
    ]);
    expect(fetchMock.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        body: JSON.stringify({ query: "How many leave days?", strategy: "multi", top_k: 2 }),
        headers: expect.objectContaining({ Authorization: "Bearer test-sag-token" }),
        method: "POST",
      }),
    );
    expect(results.map((item) => item.title)).toEqual(["Leave policy", "Engineering handbook"]);
    expect(results.every((item) => item.documentId === null)).toBe(true);
  });

  it("fails closed when a document deny rule was not partitioned into a source ACL", async () => {
    await expect(
      new SagClient(config()).search({
        deniedDocumentIds: ["restricted-document"],
        query: "restricted question",
        sourceIds: ["mixed-source"],
        strategy: "vector",
        topK: 5,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("implements the official ingest, status and delete paths", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(sagDocument, 201))
      .mockResolvedValueOnce(jsonResponse({ ...sagDocument, status: "ready" }))
      .mockResolvedValueOnce(jsonResponse({ detail: "文档已删除" }));
    vi.stubGlobal("fetch", fetchMock);
    const client = new SagClient(config());

    await client.ingestText({ sourceId: "source-hr", text: "Policy body", title: "Policy" });
    const ready = await client.getDocument("source-hr", "document-1");
    await client.deleteDocument("source-hr", "document-1");

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "http://sag.test/api/v1/sources/source-hr/documents/ingest",
      "http://sag.test/api/v1/sources/source-hr/documents/document-1",
      "http://sag.test/api/v1/sources/source-hr/documents/document-1",
    ]);
    expect(ready.status).toBe("ready");
    expect(fetchMock.mock.calls[2]?.[1]).toEqual(expect.objectContaining({ method: "DELETE" }));
  });

  it("creates a file-upload source using the official V2 request body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(sagSource, 201));
    vi.stubGlobal("fetch", fetchMock);

    const source = await new SagClient(config()).createSource({
      description: "HR policies",
      name: "HR",
    });

    expect(source.id).toBe("source-hr");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://sag.test/api/v1/sources",
      expect.objectContaining({
        body: JSON.stringify({
          config: {},
          connector_kind: "file_upload",
          description: "HR policies",
          name: "HR",
        }),
        method: "POST",
      }),
    );
  });

  it("does not call SAG without a configured service token", async () => {
    await expect(new SagClient(config("replace-with-sag-jwt")).listDocuments("source-hr")).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it("converts aborts into a safe timeout error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(Object.assign(new Error("internal socket detail"), { name: "TimeoutError" })),
    );

    await expect(new SagClient(config()).listDocuments("source-hr")).rejects.toThrow(
      "SAG request timed out",
    );
  });
});
