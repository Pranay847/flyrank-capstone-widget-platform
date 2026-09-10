# Evidence

This file is filled from executable tests. Run \`npm test\` to reproduce every proof.

| Requirement | Proof |
|---|---|
| Authenticated CRUD | \`auth and widget CRUD are tenant isolated\` |
| Multi-tenant isolation | Tenant B receives 404 for tenant A's widget and cannot see its submissions. |
| Embed snippet | \`versioned widget delivery has cache headers and CORS\` |
| Cached public delivery | The same test asserts \`immutable\` on the script and short \`max-age\` on config. |
| Cross-origin submissions | \`cross-origin valid submission is stored and dashboarded\` |
| Boundary validation | \`malformed and oversized payloads return clean 4xx JSON\` |
| Persistent rate limiting | \`burst traffic returns 429 while another IP still succeeds\` |
| Spam prevention | \`honeypot submissions are accepted but never stored\` |
| Geo fallback | \`geo provider fallback and total outage both degrade safely\` |
| Safe side effects | \`notification failure never rolls back a stored lead and creates an alert\` |
| Background job | Notification work is inserted into \`jobs\`, retried, and alerted after exhaustion. |
| Idempotency | \`idempotency key stores exactly one submission\` |
| Layered architecture | \`src/http\`, \`src/services\`, \`src/repositories\`, \`src/db\`, and \`src/jobs\`. |
| Real persistence | \`migrations/001_init.sql\` defines foreign keys, uniqueness, and query indexes. |
| Secrets clean | \`.env\` is ignored; \`.env.example\` contains local placeholders only. |

## Test transcript

_Generated after the final verification run._

