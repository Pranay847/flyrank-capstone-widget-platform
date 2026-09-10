# Build log

## Design session

AI helped translate the capstone brief into a layered architecture and a small acceptance-test matrix. I kept the explicit non-goal and SQLite scope to avoid inflating a backend exercise into a full SaaS frontend.

## Core implementation

AI drafted route and repository boundaries. I retained tenant IDs in every private query, replaced in-memory abuse counters with a persistent table, and made body-size checks happen before JSON parsing.

## Resilience implementation

AI proposed a geo fallback chain and durable notification jobs. I adjusted the ordering so the submission is committed before the side effect is queued, added idempotency at the database boundary, and made terminal job failures visible through tenant-scoped alerts.

## Verification

AI helped enumerate adversarial probes. I ran the complete automated suite and recorded real output in \`EVIDENCE.md\`. Any future maintainer should rerun \`npm test\` rather than trusting the pasted transcript.

