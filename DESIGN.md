# Design

## Problem

Customers need a tiny embeddable lead form that works on websites the platform does not control. The backend must treat every public request as hostile while remaining fast and resilient when optional dependencies fail.

## Data model

- \`tenants\`: owner identity and hashed API token.
- \`widgets\`: tenant-owned presentation and origin policy.
- \`submissions\`: validated leads linked to both widget and tenant, optionally enriched with geography.
- \`rate_limits\`: persistent fixed-window counters for IP and widget keys.
- \`jobs\`: durable, idempotent notification work with retry metadata.
- \`job_alerts\`: terminal failures visible to the owner.

Indexes cover tenant widget lookup, tenant submission dashboards, per-widget time queries, and job polling.

## API surfaces

1. Authenticated owner API: widget CRUD, embed snippets, submissions, statistics, alerts.
2. Public delivery API: versioned JavaScript and cached widget configuration.
3. Public capture API: preflight and cross-origin submissions through validation, abuse controls, enrichment, storage, and an asynchronous side effect.

## Layers

HTTP handlers -> domain services -> repositories -> SQLite. The worker consumes the durable job table independently of the request path.

## Explicit non-goal

This project does not include a drag-and-drop form designer or production CDN. The demo proves the full backend contract with a minimal form on a second origin.

