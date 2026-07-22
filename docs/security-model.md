# Identity and knowledge authorization model

## Request chain

1. The browser authenticates with Keycloak through Authorization Code + PKCE.
2. `POST /api/v1/agent/query` accepts only a Bearer access token and question fields.
3. The API verifies the RS256 signature with the fixed issuer's JWKS and validates `iss`, `aud`, and token time claims.
4. The verified `sub` is mapped to one active MySQL user in one active organization.
5. MySQL loads a consistent snapshot of department memberships, application roles, active knowledge spaces, and ACL entries.
6. The policy evaluator applies organization isolation and deny precedence.
7. Only the resulting SAG source ids enter the request-scoped Pi Agent tool.

The client cannot submit organization, user, role, department, space, source, or denied-document identifiers to the query endpoint.

## Trust decisions

- Keycloak answers **who the caller is**.
- MySQL answers **which knowledge the caller may retrieve**.
- Keycloak realm roles are retained for observability/UI hints, but are not trusted as the knowledge ACL source.
- SAG is a retrieval engine, not an authorization authority.
- The language model never receives the ACL table or unauthorized source ids.

## Read policy

For an active space in the caller's organization:

1. A matching `READ / DENY` entry always rejects access.
2. `PUBLIC` is readable when no matching deny exists.
3. `RESTRICTED` requires a matching `READ / ALLOW` or `MANAGE / ALLOW`.
4. Principals may be all employees, the current user, one of the user's departments, or one of the user's application roles.
5. A missing SAG source id excludes the space from retrieval until provisioning completes.
6. An unknown, disabled, or cross-organization user fails closed.

Documents inherit the knowledge-space policy because the pinned SAG V2 search result does not expose a reliable document id. Narrower documents must be placed in a separate restricted space.

## Key rotation

The verifier builds one remote JWKS resolver from the configured `OIDC_ISSUER`. The library caches resolved keys and refreshes them when Keycloak rotates signing keys. The issuer is configuration, never a token-supplied URL.

## Current verification boundary

Automated tests cover Bearer enforcement, real RSA/JWKS verification, audience rejection, unprovisioned identities, organization isolation, public/restricted access, deny precedence, and controller scope derivation. Live Keycloak login and MySQL transaction tests remain blocked until the local Docker/WSL backend is available.
