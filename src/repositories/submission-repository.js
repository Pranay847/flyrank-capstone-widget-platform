import { id, nowIso } from "../utils.js";

function mapSubmission(row) {
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenant_id,
    widgetId: row.widget_id,
    email: row.email,
    name: row.name,
    message: row.message,
    country: row.country,
    city: row.city,
    userAgent: row.user_agent,
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at
  };
}

export class SubmissionRepository {
  constructor(db) {
    this.db = db;
  }

  findIdempotent(widgetId, key) {
    if (!key) return null;
    return mapSubmission(this.db.prepare(
      "SELECT * FROM submissions WHERE widget_id = ? AND idempotency_key = ?"
    ).get(widgetId, key));
  }

  create(input) {
    const submissionId = id("sub");
    this.db.prepare(
      "INSERT INTO submissions " +
      "(id, tenant_id, widget_id, email, name, message, country, city, ip_hash, user_agent, idempotency_key, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      submissionId,
      input.tenantId,
      input.widgetId,
      input.email,
      input.name || null,
      input.message || null,
      input.country || null,
      input.city || null,
      input.ipHash,
      input.userAgent || null,
      input.idempotencyKey || null,
      nowIso()
    );
    return this.findOwned(submissionId, input.tenantId);
  }

  findOwned(idValue, tenantId) {
    return mapSubmission(this.db.prepare(
      "SELECT * FROM submissions WHERE id = ? AND tenant_id = ?"
    ).get(idValue, tenantId));
  }

  listOwned(tenantId, limit = 100) {
    return this.db.prepare(
      "SELECT * FROM submissions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?"
    ).all(tenantId, limit).map(mapSubmission);
  }

  countForWidget(widgetId) {
    return this.db.prepare(
      "SELECT COUNT(*) AS count FROM submissions WHERE widget_id = ?"
    ).get(widgetId).count;
  }

  stats(tenantId) {
    const totals = this.db.prepare(
      "SELECT COUNT(*) AS total FROM submissions WHERE tenant_id = ?"
    ).get(tenantId);
    const byWidget = this.db.prepare(
      "SELECT widget_id AS widgetId, COUNT(*) AS count FROM submissions " +
      "WHERE tenant_id = ? GROUP BY widget_id ORDER BY count DESC"
    ).all(tenantId);
    const byCountry = this.db.prepare(
      "SELECT COALESCE(country, 'Unknown') AS country, COUNT(*) AS count FROM submissions " +
      "WHERE tenant_id = ? GROUP BY COALESCE(country, 'Unknown') ORDER BY count DESC"
    ).all(tenantId);
    const byDay = this.db.prepare(
      "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM submissions " +
      "WHERE tenant_id = ? GROUP BY substr(created_at, 1, 10) ORDER BY day DESC LIMIT 30"
    ).all(tenantId);
    return { total: totals.total, byWidget, byCountry, byDay };
  }
}

