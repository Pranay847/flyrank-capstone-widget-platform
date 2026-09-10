import { id, nowIso, parseJson } from "../utils.js";

function mapWidget(row) {
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    type: row.type,
    title: row.title,
    description: row.description,
    buttonText: row.button_text,
    fields: parseJson(row.fields_json, []),
    allowedOrigins: parseJson(row.allowed_origins_json, []),
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export class WidgetRepository {
  constructor(db) {
    this.db = db;
  }

  create(tenantId, input) {
    const widgetId = input.id ?? id("wid");
    const now = nowIso();
    this.db.prepare(
      "INSERT INTO widgets " +
      "(id, tenant_id, name, type, title, description, button_text, fields_json, allowed_origins_json, active, created_at, updated_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      widgetId,
      tenantId,
      input.name,
      input.type,
      input.title,
      input.description,
      input.buttonText,
      JSON.stringify(input.fields),
      JSON.stringify(input.allowedOrigins),
      input.active ? 1 : 0,
      now,
      now
    );
    return this.findOwned(widgetId, tenantId);
  }

  listOwned(tenantId) {
    return this.db.prepare(
      "SELECT * FROM widgets WHERE tenant_id = ? ORDER BY updated_at DESC"
    ).all(tenantId).map(mapWidget);
  }

  findOwned(id, tenantId) {
    return mapWidget(this.db.prepare(
      "SELECT * FROM widgets WHERE id = ? AND tenant_id = ?"
    ).get(id, tenantId));
  }

  findPublic(id) {
    return mapWidget(this.db.prepare(
      "SELECT * FROM widgets WHERE id = ? AND active = 1"
    ).get(id));
  }

  updateOwned(idValue, tenantId, input) {
    const current = this.findOwned(idValue, tenantId);
    if (!current) return null;
    const merged = { ...current, ...input, updatedAt: nowIso() };
    this.db.prepare(
      "UPDATE widgets SET name = ?, type = ?, title = ?, description = ?, button_text = ?, " +
      "fields_json = ?, allowed_origins_json = ?, active = ?, updated_at = ? " +
      "WHERE id = ? AND tenant_id = ?"
    ).run(
      merged.name,
      merged.type,
      merged.title,
      merged.description,
      merged.buttonText,
      JSON.stringify(merged.fields),
      JSON.stringify(merged.allowedOrigins),
      merged.active ? 1 : 0,
      merged.updatedAt,
      idValue,
      tenantId
    );
    return this.findOwned(idValue, tenantId);
  }

  deleteOwned(idValue, tenantId) {
    return this.db.prepare(
      "DELETE FROM widgets WHERE id = ? AND tenant_id = ?"
    ).run(idValue, tenantId).changes === 1;
  }
}

