import { id, nowIso, parseJson } from "../utils.js";

function mapJob(row) {
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenant_id,
    type: row.type,
    payload: parseJson(row.payload_json, {}),
    idempotencyKey: row.idempotency_key,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    runAt: row.run_at,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export class JobRepository {
  constructor(db) {
    this.db = db;
  }

  enqueue(input) {
    const jobId = id("job");
    const now = nowIso();
    this.db.prepare(
      "INSERT OR IGNORE INTO jobs " +
      "(id, tenant_id, type, payload_json, idempotency_key, status, attempts, max_attempts, run_at, created_at, updated_at) " +
      "VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?, ?)"
    ).run(
      jobId,
      input.tenantId,
      input.type,
      JSON.stringify(input.payload),
      input.idempotencyKey,
      input.maxAttempts,
      Date.now(),
      now,
      now
    );
    return mapJob(this.db.prepare(
      "SELECT * FROM jobs WHERE idempotency_key = ?"
    ).get(input.idempotencyKey));
  }

  claimNext(nowMs = Date.now()) {
    const row = this.db.prepare(
      "SELECT * FROM jobs WHERE status = 'pending' AND run_at <= ? ORDER BY run_at, created_at LIMIT 1"
    ).get(nowMs);
    if (!row) return null;
    this.db.prepare(
      "UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ?"
    ).run(nowIso(), row.id);
    return mapJob(this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(row.id));
  }

  complete(jobId) {
    this.db.prepare(
      "UPDATE jobs SET status = 'done', last_error = NULL, updated_at = ? WHERE id = ?"
    ).run(nowIso(), jobId);
  }

  retry(job, error, delayMs) {
    this.db.prepare(
      "UPDATE jobs SET status = 'pending', run_at = ?, last_error = ?, updated_at = ? WHERE id = ?"
    ).run(Date.now() + delayMs, String(error.message || error), nowIso(), job.id);
  }

  fail(job, error) {
    const message = String(error.message || error).slice(0, 1000);
    this.db.prepare(
      "UPDATE jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?"
    ).run(message, nowIso(), job.id);
    this.db.prepare(
      "INSERT INTO job_alerts (id, tenant_id, job_id, message, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run(id("alert"), job.tenantId, job.id, message, nowIso());
  }

  listAlerts(tenantId) {
    return this.db.prepare(
      "SELECT id, job_id AS jobId, message, created_at AS createdAt " +
      "FROM job_alerts WHERE tenant_id = ? ORDER BY created_at DESC"
    ).all(tenantId);
  }

  getByIdempotency(key) {
    return mapJob(this.db.prepare(
      "SELECT * FROM jobs WHERE idempotency_key = ?"
    ).get(key));
  }
}

