import { ApiError } from "../errors.js";
import { hash, sanitizeText } from "../utils.js";

function originAllowed(widget, origin) {
  if (!origin) return true;
  return widget.allowedOrigins.includes("*") || widget.allowedOrigins.includes(origin);
}

function validateSubmission(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "invalid_submission", "Submission must be a JSON object");
  }
  // Check length before truncating: slicing an overlong address can leave a
  // different but still well-formed address that would be stored as the lead.
  const rawEmail = typeof input.email === "string" ? input.email.trim() : "";
  if (rawEmail.length > 254) {
    throw new ApiError(422, "invalid_email", "A valid email address is required");
  }
  const email = rawEmail.toLowerCase();
  const name = sanitizeText(input.name ?? "", 100);
  const message = sanitizeText(input.message ?? "", 2000);
  const website = sanitizeText(input.website ?? "", 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(422, "invalid_email", "A valid email address is required");
  }
  return { email, name, message, website };
}

export class SubmissionService {
  constructor({ widgets, submissions, rateLimits, jobs, geo, config }) {
    this.widgets = widgets;
    this.submissions = submissions;
    this.rateLimits = rateLimits;
    this.jobs = jobs;
    this.geo = geo;
    this.config = config;
  }

  getWidgetForOrigin(widgetId, origin) {
    const widget = this.widgets.findPublic(widgetId);
    if (!widget) throw new ApiError(404, "widget_not_found", "Widget not found");
    if (!originAllowed(widget, origin)) {
      throw new ApiError(403, "origin_not_allowed", "This origin is not allowed for the widget");
    }
    return widget;
  }

  async submit({ widgetId, origin, ip, userAgent, idempotencyKey, body }) {
    const widget = this.getWidgetForOrigin(widgetId, origin);
    const cleanKey = sanitizeText(idempotencyKey ?? "", 120) || null;
    const prior = this.submissions.findIdempotent(widget.id, cleanKey);
    if (prior) return { submission: prior, replayed: true };

    const ipResult = this.rateLimits.consume(
      "ip:" + hash(ip),
      this.config.rateLimitIpMax,
      this.config.rateLimitWindowSeconds
    );
    const widgetResult = this.rateLimits.consume(
      "widget:" + widget.id,
      this.config.rateLimitWidgetMax,
      this.config.rateLimitWindowSeconds
    );
    if (!ipResult.allowed || !widgetResult.allowed) {
      const resetAt = Math.max(ipResult.resetAt, widgetResult.resetAt);
      throw new ApiError(429, "rate_limited", "Too many submissions", { resetAt });
    }

    const input = validateSubmission(body);
    if (input.website) {
      return { spamFiltered: true };
    }

    const geo = await this.geo.locate(ip);
    const submission = this.submissions.create({
      tenantId: widget.tenantId,
      widgetId: widget.id,
      email: input.email,
      name: input.name,
      message: input.message,
      country: geo?.country,
      city: geo?.city,
      ipHash: hash(ip),
      userAgent,
      idempotencyKey: cleanKey
    });

    try {
      this.jobs.enqueue({
        tenantId: widget.tenantId,
        type: "lead-notification",
        payload: { submissionId: submission.id, widgetId: widget.id, email: submission.email },
        idempotencyKey: "notify:" + submission.id,
        maxAttempts: this.config.jobMaxAttempts
      });
    } catch (error) {
      console.error("job_enqueue_failed", error);
    }

    return { submission, replayed: false, geoProvider: geo?.provider ?? null };
  }
}

