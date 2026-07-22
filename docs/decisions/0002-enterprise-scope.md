# ADR 0002: Enterprise scope

- Status: accepted
- Date: 2026-07-21

## Decision

Build a single-company platform with departments, roles, knowledge spaces, and document-level authorization. Reserve organization identifiers in the schema but do not claim production SaaS multi-tenancy.

Use synthetic HR, finance, engineering, and administration data in the public repository. Do not include confidential or copied enterprise material.

## Consequences

- Permission behavior can be tested realistically without pretending to operate a real enterprise.
- All resume claims must be backed by repository tests or benchmark artifacts.
