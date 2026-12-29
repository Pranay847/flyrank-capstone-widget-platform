import fs from "node:fs";
import http from "node:http";
import { openDatabase } from "./db/database.js";
import { errorPayload, ApiError } from "./errors.js";
import { JobWorker } from "./jobs/worker.js";
import { JobRepository } from "./repositories/job-repository.js";
import { RateLimitRepository } from "./repositories/rate-limit-repository.js";
import { SubmissionRepository } from "./repositories/submission-repository.js";
import { TenantRepository } from "./repositories/tenant-repository.js";
import { WidgetRepository } from "./repositories/widget-repository.js";
import { AuthService } from "./services/auth-service.js";
import { DashboardService } from "./services/dashboard-service.js";
import { GeoService } from "./services/geo-service.js";
import { NotificationService } from "./services/notification-service.js";
import { SubmissionService } from "./services/submission-service.js";
import { WidgetService } from "./services/widget-service.js";
import {
  clientIp,
  corsHeaders,
  readJson,
  requestContext,
  writeEmpty,
  writeJson
} from "./http/response.js";

const widgetScript = fs.readFileSync(new URL("../public/widget.v1.js", import.meta.url), "utf8");
const demoPage = fs.readFileSync(new URL("../public/customer-site.html", import.meta.url), "utf8");
const dashboardPage = fs.readFileSync(new URL("../public/dashboard.html", import.meta.url), "utf8");
const apiSpec = fs.readFileSync(new URL("../openapi.yaml", import.meta.url), "utf8");

function pathMatch(pathname, pattern) {
  const match = pathname.match(pattern);
  if (!match) return null;
  try {
    return match.slice(1).map(decodeURIComponent);
  } catch {
    throw new ApiError(400, "invalid_path", "Path contains malformed percent-encoding");
  }
}

function authTenant(req, auth) {
  return auth.authenticate(req.headers.authorization);
}

export function createApplication(options) {
  const config = options.config;
  const db = options.db ?? openDatabase(config.databasePath);
  const tenants = new TenantRepository(db);
  const widgets = new WidgetRepository(db);
  const submissions = new SubmissionRepository(db);
  const rateLimits = new RateLimitRepository(db);
  const jobs = new JobRepository(db);
  const auth = new AuthService(tenants);
  const widgetService = new WidgetService(widgets, config.publicBaseUrl);
  const geo = options.geo ?? new GeoService(config);
  const notification = options.notification ?? new NotificationService(config.notificationMode);
  const submissionService = new SubmissionService({
    widgets,
    submissions,
    rateLimits,
    jobs,
    geo,
    config
  });
  const dashboard = new DashboardService(submissions, jobs);
  const worker = new JobWorker({ jobs, notification, pollMs: config.jobPollMs });

  const server = http.createServer(async (req, res) => {
    const context = requestContext(req);
    const url = new URL(req.url, "http://localhost");
    const method = req.method || "GET";
    let status = 500;
    try {
      if (method === "GET" && url.pathname === "/health") {
        status = 200;
        return writeJson(res, status, { status: "ok", worker: "ready", version: "1.0.0" });
      }

      if (method === "GET" && url.pathname === "/assets/widget.v1.js") {
        status = 200;
        res.writeHead(status, {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "public, max-age=31536000, immutable",
          "Access-Control-Allow-Origin": "*",
          "X-Content-Type-Options": "nosniff"
        });
        return res.end(widgetScript);
      }

      if (method === "GET" && url.pathname === "/demo") {
        status = 200;
        res.writeHead(status, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store"
        });
        return res.end(demoPage.replaceAll("http://localhost:3000", config.publicBaseUrl));
      }

      if (method === "GET" && url.pathname === "/dashboard") {
        status = 200;
        res.writeHead(status, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'",
          "X-Content-Type-Options": "nosniff"
        });
        return res.end(dashboardPage);
      }

      if (method === "GET" && url.pathname === "/openapi.yaml") {
        status = 200;
        res.writeHead(status, {
          "Content-Type": "application/yaml; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          "X-Content-Type-Options": "nosniff"
        });
        return res.end(apiSpec);
      }

      let match = pathMatch(url.pathname, /^\/public\/widgets\/([^/]+)\/config$/);
      if (method === "GET" && match) {
        const body = widgetService.publicConfig(match[0]);
        status = 200;
        return writeJson(res, status, body, {
          "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
          "Access-Control-Allow-Origin": "*"
        });
      }

      match = pathMatch(url.pathname, /^\/public\/widgets\/([^/]+)\/submissions$/);
      if (method === "OPTIONS" && match) {
        const origin = String(req.headers.origin || "");
        submissionService.getWidgetForOrigin(match[0], origin);
        status = 204;
        return writeEmpty(res, status, corsHeaders(origin));
      }

      if (method === "POST" && match) {
        const origin = String(req.headers.origin || "");
        const body = await readJson(req, config.bodyLimitBytes);
        const result = await submissionService.submit({
          widgetId: match[0],
          origin,
          ip: clientIp(req),
          userAgent: String(req.headers["user-agent"] || ""),
          idempotencyKey: req.headers["idempotency-key"],
          body
        });
        const headers = corsHeaders(origin);
        if (result.spamFiltered) {
          status = 202;
          return writeJson(res, status, { accepted: true }, headers);
        }
        status = result.replayed ? 200 : 201;
        return writeJson(res, status, {
          accepted: true,
          replayed: result.replayed,
          submissionId: result.submission.id,
          geoProvider: result.geoProvider ?? null
        }, headers);
      }

      if (url.pathname.startsWith("/api/")) {
        const tenant = authTenant(req, auth);

        if (method === "GET" && url.pathname === "/api/widgets") {
          status = 200;
          return writeJson(res, status, { data: widgetService.list(tenant.id) });
        }
        if (method === "POST" && url.pathname === "/api/widgets") {
          const body = await readJson(req, config.bodyLimitBytes);
          status = 201;
          return writeJson(res, status, { data: widgetService.create(tenant.id, body) });
        }

        match = pathMatch(url.pathname, /^\/api\/widgets\/([^/]+)\/embed$/);
        if (method === "GET" && match) {
          status = 200;
          return writeJson(res, status, { snippet: widgetService.embedSnippet(tenant.id, match[0]) });
        }

        match = pathMatch(url.pathname, /^\/api\/widgets\/([^/]+)$/);
        if (match) {
          if (method === "GET") {
            status = 200;
            return writeJson(res, status, { data: widgetService.get(tenant.id, match[0]) });
          }
          if (method === "PATCH") {
            const body = await readJson(req, config.bodyLimitBytes);
            status = 200;
            return writeJson(res, status, { data: widgetService.update(tenant.id, match[0], body) });
          }
          if (method === "DELETE") {
            widgetService.delete(tenant.id, match[0]);
            status = 204;
            return writeEmpty(res, status);
          }
        }

        if (method === "GET" && url.pathname === "/api/dashboard/submissions") {
          const requested = Number.parseInt(url.searchParams.get("limit") || "100", 10);
          const limit = Number.isFinite(requested) ? Math.min(200, Math.max(1, requested)) : 100;
          status = 200;
          return writeJson(res, status, { data: dashboard.list(tenant.id, limit) });
        }
        if (method === "GET" && url.pathname === "/api/dashboard/stats") {
          status = 200;
          return writeJson(res, status, { data: dashboard.stats(tenant.id) });
        }
        if (method === "GET" && url.pathname === "/api/dashboard/alerts") {
          status = 200;
          return writeJson(res, status, { data: dashboard.alerts(tenant.id) });
        }
      }

      throw new ApiError(404, "not_found", "Route not found");
    } catch (error) {
      const failure = errorPayload(error);
      status = failure.status;
      const origin = String(req.headers.origin || "");
      const headers = url.pathname.startsWith("/public/") ? corsHeaders(origin) : {};
      return writeJson(res, status, failure.body, headers);
    } finally {
      console.log(JSON.stringify({
        timestamp: new Date().toISOString(),
        requestId: context.requestId,
        method,
        path: url.pathname,
        status,
        durationMs: Date.now() - context.startedAt
      }));
    }
  });

  return {
    server,
    worker,
    db,
    repositories: { tenants, widgets, submissions, rateLimits, jobs },
    services: { auth, widgetService, submissionService, dashboard, geo, notification }
  };
}
