# Architecture

## Product boundary

The platform is a single-company, multi-department enterprise knowledge Q&A system. The product architecture is extensible to more departments, but the public demonstration uses synthetic HR, finance, engineering, and administration knowledge.

## Runtime request path

1. Keycloak authenticates the employee through OIDC.
2. The authorization module resolves department memberships, roles, knowledge spaces, and document constraints from MySQL.
3. A request-scoped Pi Agent session receives only the resolved authorization scope.
4. Pi Agent may call project-defined knowledge tools. Built-in coding tools are disabled.
5. `SAGKnowledgeTool` executes source-scoped retrieval and returns registered evidence.
6. Pi Agent can perform a bounded follow-up retrieval when evidence is insufficient.
7. The citation validator rejects references that were not returned in the current execution.
8. The audit module records the decision path without storing secrets or raw provider credentials.

The implemented identity and ACL rules are specified in [`security-model.md`](security-model.md).

## Trust boundaries

- The browser never calls SAG, MySQL, Redis, MinIO, or Elasticsearch directly.
- SAG is not an authorization authority. It receives only server-resolved source ids.
- Model output is untrusted until citations and response shape are validated.
- Uploaded document text is untrusted and must never override system or authorization instructions.
- Keycloak authenticates identities; application authorization remains in the NestJS control plane.
- Knowledge roles and department memberships are reloaded from MySQL for each scope resolution; token roles do not grant knowledge access by themselves.

## Deployment model

The first release is a modular monolith plus an independently deployed SAG service. This keeps authorization and transactions coherent while allowing the retrieval workload to scale separately. Microservice extraction is deferred until measurements justify it.
