# ADR 0001: System boundaries

- Status: accepted
- Date: 2026-07-21

## Decision

Use Pi Agent as the Q&A orchestration runtime and SAG as a retrieval-only service. Keep organization, authorization, document lifecycle, auditing, evaluation, and citation validation in the application control plane.

Pi Agent and SAG remain pinned upstream dependencies. Integration happens through adapters and contract tests rather than forks.

## Consequences

- The application can prove which behavior is project-owned.
- Retrieval can evolve independently from the enterprise control plane.
- SAG's built-in answer generation is not used in the main request path.
- The application must own evidence normalization and citation verification.
