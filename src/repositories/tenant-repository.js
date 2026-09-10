import { hash, nowIso } from "../utils.js";

export class TenantRepository {
  constructor(db) {
    this.db = db;
  }

  upsert(id, name, token) {
    this.db.prepare(
      "INSERT INTO tenants (id, name, token_hash, created_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(id) DO UPDATE SET name = excluded.name, token_hash = excluded.token_hash"
    ).run(id, name, hash(token), nowIso());
    return this.findById(id);
  }

  findById(id) {
    return this.db.prepare("SELECT id, name, created_at FROM tenants WHERE id = ?").get(id) ?? null;
  }

  findByToken(token) {
    return this.db.prepare(
      "SELECT id, name, created_at FROM tenants WHERE token_hash = ?"
    ).get(hash(token)) ?? null;
  }
}

