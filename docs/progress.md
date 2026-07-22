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
