import path from "node:path";

function integer(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function loadConfig(overrides = {}) {
  const config = {
    port: integer("PORT", 3000),
    databasePath: process.env.DATABASE_PATH ?? path.resolve("data/widget-platform.db"),
    tenantAToken: process.env.TENANT_A_TOKEN ?? "demo-tenant-a-token",
    tenantBToken: process.env.TENANT_B_TOKEN ?? "demo-tenant-b-token",
    geoProviderAMode: process.env.GEO_PROVIDER_A_MODE ?? "mock",
    geoProviderBMode: process.env.GEO_PROVIDER_B_MODE ?? "mock",
    notificationMode: process.env.NOTIFICATION_MODE ?? "console",
    rateLimitIpMax: integer("RATE_LIMIT_IP_MAX", 5),
    rateLimitWidgetMax: integer("RATE_LIMIT_WIDGET_MAX", 50),
    rateLimitWindowSeconds: integer("RATE_LIMIT_WINDOW_SECONDS", 60),
    jobPollMs: integer("JOB_POLL_MS", 500),
    jobMaxAttempts: integer("JOB_MAX_ATTEMPTS", 3),
    bodyLimitBytes: 32 * 1024,
    publicBaseUrl: process.env.PUBLIC_BASE_URL ?? "http://localhost:3000"
  };
  return { ...config, ...overrides };
}

