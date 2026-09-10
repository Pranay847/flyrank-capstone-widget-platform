# FlyRank Capstone: Embeddable Widget & Lead-Capture Platform

A hardened, multi-tenant backend that lets customers create widgets, embed them on another origin with one script tag, safely collect public submissions, enrich leads, and inspect analytics.

## Architecture

    Widget owner -> authenticated management API -> SQLite repositories
    Customer site -> versioned widget.js -> cached public configuration
    Visitor -> CORS submission API -> validation -> persistent rate limit -> spam guard
                                          -> geo fallback -> submission storage
                                          -> durable notification job -> retry / alert
    Owner -> dashboard API -> tenant-isolated submissions and aggregates

The code is layered into HTTP routing, services, repositories, persistence, and a durable job worker. A second-origin demo page is included at \`/demo\` and may also be served independently.

## Quick start

Requires Node.js 24+ (or Docker).

    npm run start:demo

Then open the second-origin customer page at <http://localhost:4000> and the owner dashboard at <http://localhost:3000/dashboard>. The development tokens are documented in \`.env.example\`; change them outside local demonstrations.

    npm test

Docker:

    docker compose up --build

## Core API

| Method | Path | Auth | Purpose |
|---|---|---:|---|
| \`GET\` | \`/health\` | No | Health and worker status |
| \`GET\` | \`/dashboard\` | No | Local owner dashboard shell |
| \`GET\` | \`/openapi.yaml\` | No | OpenAPI contract |
| \`GET/POST\` | \`/api/widgets\` | Bearer | List or create tenant widgets |
| \`GET/PATCH/DELETE\` | \`/api/widgets/:id\` | Bearer | Tenant-isolated widget CRUD |
| \`GET\` | \`/api/widgets/:id/embed\` | Bearer | Copyable script snippet |
| \`GET\` | \`/assets/widget.v1.js\` | No | Long-cached versioned loader |
| \`GET\` | \`/public/widgets/:id/config\` | No | Short-cached public configuration |
| \`OPTIONS/POST\` | \`/public/widgets/:id/submissions\` | No | CORS preflight and lead capture |
| \`GET\` | \`/api/dashboard/submissions\` | Bearer | Tenant submissions |
| \`GET\` | \`/api/dashboard/stats\` | Bearer | Daily, widget, and country aggregates |
| \`GET\` | \`/api/dashboard/alerts\` | Bearer | Exhausted background-job alerts |

Use \`Authorization: Bearer demo-tenant-a-token\` for the seeded local tenant.

## Security and resilience

- Every owner query includes the authenticated tenant ID.
- Request bodies are capped at 32 KiB and validated before business logic.
- CORS checks widget-specific allowed origins and handles preflight.
- Rate limits are persisted in SQLite per IP and per widget.
- A honeypot blocks bots without disclosing the filter.
- Geolocation tries provider A, then B, and stores without geo if both fail.
- Notification failures happen after storage in a durable retry queue.
- Idempotency keys make retried submissions resolve to one stored row.
- There is no runtime AI call, so the shared AI cost-metering requirement is not applicable.

## Evidence and limitations

See [EVIDENCE.md](EVIDENCE.md) for executable proof and [BUILDLOG.md](BUILDLOG.md) for the AI-assisted build record.

Limitations: SQLite is intentionally used for the zero-cost local evaluation path. A horizontally scaled deployment should move the same repository contracts to PostgreSQL and use a distributed rate-limit store. The included widget UI is deliberately minimal because the capstone is graded on backend behavior.
