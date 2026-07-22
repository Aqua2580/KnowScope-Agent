# SAG V2 integration contract

## Frozen upstream

- Repository: `Zleap-AI/SAG`
- Commit: `f655489a8cf9e8c8ebba35c9a6c3614bb51deae6`
- Backend package floor at that commit: `zleap-sag>=0.7.1`
- Runtime boundary: this project calls SAG REST endpoints; it does not import or fork SAG internals.

The Compose build uses the exact upstream commit. Upgrades are explicit: update the commit, re-run the adapter tests, then perform a live ingest/search/delete acceptance test.

## Endpoints used

| Operation | Method and path | Project use |
| --- | --- | --- |
| Create source | `POST /api/v1/sources` | Provision one retrieval partition per knowledge space |
| List documents | `GET /api/v1/sources/{source_id}/documents` | Recover from an ingest/commit crash window |
| Ingest text | `POST /api/v1/sources/{source_id}/documents/ingest` | Submit normalized Markdown asynchronously |
| Read status | `GET /api/v1/sources/{source_id}/documents/{document_id}` | Poll `pending/loading/extracting/ready/failed` |
| Delete | `DELETE /api/v1/sources/{source_id}/documents/{document_id}` | Remove the remote document and derived index |
| Search | `POST /api/v1/sources/{source_id}/search` | Return evidence to the Pi Agent tool |

Every call carries the service identity in `Authorization: Bearer <SAG_API_TOKEN>`.

## Authorization boundary

SAG V2 `SectionOut` exposes `source_id` and `chunk_id`, but not `document_id`. Therefore:

1. A knowledge space maps one-to-one to a SAG source.
2. Employees may search only source ids produced by the application ACL resolver.
3. Documents inherit their knowledge-space read policy.
4. A document requiring narrower access must live in a separate restricted knowledge space.
5. If an unresolved document deny list reaches the SAG adapter, the request fails closed before network retrieval.

This is an explicit security boundary, not a claim that SAG itself provides enterprise multi-role authorization.

## Durable ingest lifecycle

1. MySQL stores the document version and SHA-256.
2. The same transaction creates one outbox event with a unique `dedupe_key`.
3. The worker generates a deterministic SAG title from version id + content hash.
4. Before ingest, it lists the source and reuses an exact filename match. This handles a crash after SAG accepted the document but before MySQL stored the SAG id.
5. Non-terminal statuses are rescheduled for polling; `ready` activates the version; `failed` records the sanitized error.

The current stage implements the SAG client, lifecycle domain service, SQL constraints, and isolated contract tests. The live MySQL worker is intentionally deferred until Docker/WSL is available for transactional acceptance.
