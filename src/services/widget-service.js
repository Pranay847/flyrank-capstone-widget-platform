import { ApiError } from "../errors.js";
import { sanitizeText } from "../utils.js";

const WIDGET_TYPES = new Set(["signup", "contact", "cta"]);
const FIELD_TYPES = new Set(["email", "name", "message"]);

function normalizeOrigin(value) {
  if (value === "*") return "*";
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== value) {
      throw new Error("origin only");
    }
    return url.origin;
  } catch {
    throw new ApiError(400, "invalid_origin", "Allowed origins must be exact HTTP(S) origins");
  }
}

export function validateWidget(input, partial = false) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "invalid_widget", "Widget input must be a JSON object");
  }
  const out = {};

  if (!partial || "name" in input) {
    out.name = sanitizeText(input.name, 80);
    if (!out.name) throw new ApiError(400, "invalid_name", "Widget name is required");
  }
  if (!partial || "type" in input) {
    out.type = input.type;
    if (!WIDGET_TYPES.has(out.type)) {
      throw new ApiError(400, "invalid_type", "Widget type must be signup, contact, or cta");
    }
  }
  if (!partial || "title" in input) {
    out.title = sanitizeText(input.title, 120);
    if (!out.title) throw new ApiError(400, "invalid_title", "Widget title is required");
  }
  if (!partial || "description" in input) {
    out.description = sanitizeText(input.description ?? "", 500);
  }
  if (!partial || "buttonText" in input) {
    out.buttonText = sanitizeText(input.buttonText ?? "Submit", 40);
    if (!out.buttonText) throw new ApiError(400, "invalid_button", "Button text is required");
  }
  if (!partial || "fields" in input) {
    if (!Array.isArray(input.fields) || input.fields.length === 0) {
      throw new ApiError(400, "invalid_fields", "At least one form field is required");
    }
    out.fields = [...new Set(input.fields)];
    if (out.fields.some((field) => !FIELD_TYPES.has(field)) || !out.fields.includes("email")) {
      throw new ApiError(400, "invalid_fields", "Fields must be email/name/message and include email");
    }
  }
  if (!partial || "allowedOrigins" in input) {
    if (!Array.isArray(input.allowedOrigins) || input.allowedOrigins.length === 0) {
      throw new ApiError(400, "invalid_origins", "At least one allowed origin is required");
    }
    out.allowedOrigins = [...new Set(input.allowedOrigins.map(normalizeOrigin))];
  }
  if (!partial || "active" in input) {
    if ("active" in input && typeof input.active !== "boolean") {
      throw new ApiError(400, "invalid_active", "Widget active must be true or false");
    }
    out.active = "active" in input ? input.active : true;
  }
  return out;
}

export class WidgetService {
  constructor(widgets, baseUrl) {
    this.widgets = widgets;
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  create(tenantId, input) {
    return this.widgets.create(tenantId, validateWidget(input));
  }

  list(tenantId) {
    return this.widgets.listOwned(tenantId);
  }

  get(tenantId, id) {
    const widget = this.widgets.findOwned(id, tenantId);
    if (!widget) throw new ApiError(404, "widget_not_found", "Widget not found");
    return widget;
  }

  update(tenantId, id, input) {
    const widget = this.widgets.updateOwned(id, tenantId, validateWidget(input, true));
    if (!widget) throw new ApiError(404, "widget_not_found", "Widget not found");
    return widget;
  }

  delete(tenantId, id) {
    if (!this.widgets.deleteOwned(id, tenantId)) {
      throw new ApiError(404, "widget_not_found", "Widget not found");
    }
  }

  publicConfig(id) {
    const widget = this.widgets.findPublic(id);
    if (!widget) throw new ApiError(404, "widget_not_found", "Widget not found");
    return {
      id: widget.id,
      type: widget.type,
      title: widget.title,
      description: widget.description,
      buttonText: widget.buttonText,
      fields: widget.fields,
      submissionUrl: this.baseUrl + "/public/widgets/" + widget.id + "/submissions"
    };
  }

  embedSnippet(tenantId, id) {
    this.get(tenantId, id);
    return '<script async src="' + this.baseUrl + '/assets/widget.v1.js?id=' + id + '"></script>';
  }
}

