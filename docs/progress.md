# Implementation progress

## 2026-07-21 — Week 1 baseline

### Verified

- TypeScript workspace created with NestJS API, Next.js Web, and shared contracts.
- Pi Agent `0.80.10` compiles with a request-scoped SAG knowledge tool and all built-in coding tools disabled.
- DeepSeek's current `deepseek-v4-flash` model exists in the pinned Pi model catalog.
- Citation validation rejects unknown citations and grounded answers without citations.
- `pnpm typecheck` passes for all TypeScript packages.
- API unit tests pass: 3 tests across 1 test file.
- Production builds pass for contracts, API, employee UI, and admin UI.
- Compiled NestJS API starts successfully; `/api/v1/health/live` returns HTTP 200 and `/docs` returns HTTP 200.
- Keycloak realm JSON parses successfully.
- `docker compose config --quiet` passes.
- Git repository initialized on branch `main`.

### Not yet verified

- MySQL bootstrap migration has not run against a live MySQL container.
- Keycloak realm import and OIDC login have not run end to end.
- SAG has not been deployed or called against a real indexed document.
- DeepSeek has not been called because no API key was supplied.
- Employee and admin UI production builds pass, but browser interaction QA is deferred.

### Environment limitation

Docker Desktop cannot start its Linux engine on this machine because the installed WSL component is outdated. Docker logs report `WSL update required`. Both `wsl --update --web-download` and the standard `wsl --update` path failed under the current Windows/network policy. Container acceptance must be repeated after WSL is updated by an administrator or Windows Update.

## 2026-07-22 — SAG adapter and durable ingest boundary

### Implemented

- SAG V2 upstream is pinned to commit `f655489a8cf9e8c8ebba35c9a6c3614bb51deae6` in Compose and the adapter contract document.
- The typed SAG client implements source creation, document listing, text ingest, status lookup, deletion, and source-scoped search.
- SAG response parsing now follows the actual V2 `SectionOut` and `DocumentOut` schemas.
- Knowledge space/SAG source is the minimum ACL unit. Unresolved document-level denies fail closed because SAG V2 search sections do not expose `document_id`.
- The document sync service uses version id + SHA-256 deterministic filenames for ingest crash recovery and status polling.
- MySQL outbox events now have organization ownership and a unique deduplication key.
- A user-facing configuration checklist distinguishes required secrets, one-time SAG identity setup, optional product choices, and later production settings.

### Verified

- `pnpm check` passes across contracts, API, and Web.
- API test suite passes: 11 tests across 3 files.
- NestJS compiled runtime starts and `/api/v1/health/live` returns HTTP 200 after the environment validator change.
- `docker compose config --quiet` accepts the pinned SAG build context and service definition.

### Acceptance still blocked by local environment

- Live SAG build, first-user registration, document indexing, and deletion cannot run until Docker Desktop's WSL backend is updated.
- Live embedding and DeepSeek calls require local `.env` credentials; no secret is required for isolated contract tests.

## 2026-07-22 — OIDC identity and pre-retrieval ACL

### Implemented

- Added pinned `jose` `6.2.4` JWT verification using the configured Keycloak issuer JWKS.
- Access tokens must pass RS256 signature, issuer, audience, expiry, and subject validation.
- Added the protected `POST /api/v1/agent/query` endpoint; request DTOs contain no authorization identifiers.
- Added a transactional MySQL ACL snapshot repository for active user, organization, department, role, space, and ACL state.
- Added application policy evaluation with organization isolation and `READ DENY` precedence.
- Added stable synthetic Keycloak subject ids, API audience mapping, demo users, memberships, roles, spaces, and ACL seed data.
- Changed MySQL initialization to execute the ordered migration directory.

### Verified in isolation

- Full workspace `pnpm check` passes; API tests pass: 19 tests across 7 files.
- Real RSA-signed JWT verification succeeds through a test JWKS endpoint.
- A correctly signed token with the wrong audience is rejected.
- Missing Bearer tokens and unprovisioned users are rejected.
- Public and matching department spaces are allowed.
- User deny overrides role allow; cross-organization rows fail closed.
- The query controller derives SAG source scope only from the verified subject and MySQL policy.
- The compiled API starts, advertises `/api/v1/agent/query` in OpenAPI, and returns HTTP 401 without a Bearer token.

### Live acceptance pending

- Keycloak import, Authorization Code + PKCE login, audience claim, and MySQL ACL queries require live containers.
- The database seed intentionally leaves `sag_source_id` empty until each knowledge space is provisioned in SAG.
