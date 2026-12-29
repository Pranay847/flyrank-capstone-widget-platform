import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createApplication } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { seedDemo } from "../src/seed.js";
import { GeoService } from "../src/services/geo-service.js";

const running = [];

async function setup(overrides = {}) {
  const config = loadConfig({
    databasePath: ":memory:",
    publicBaseUrl: "http://api.example.test",
    rateLimitIpMax: 20,
    rateLimitWidgetMax: 100,
    rateLimitWindowSeconds: 60,
    jobMaxAttempts: 3,
    ...overrides.config
  });
  const db = openDatabase(":memory:");
  const geo = overrides.providers
    ? new GeoService(config, fetch, overrides.providers)
    : overrides.geo;
  const app = createApplication({
    config,
    db,
    ...(geo ? { geo } : {}),
    ...(overrides.notification ? { notification: overrides.notification } : {})
  });
  const seeded = seedDemo(db, config);
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const address = app.server.address();
  const baseUrl = "http://127.0.0.1:" + address.port;
  const context = { ...app, seeded, config, baseUrl };
  running.push(context);
  return context;
}

afterEach(async () => {
  while (running.length) {
    const app = running.pop();
    app.worker.stop();
    await new Promise((resolve) => app.server.close(resolve));
    app.db.close();
  }
});

function auth(token = "demo-tenant-a-token") {
  return { Authorization: "Bearer " + token };
}

function widgetInput(name = "Docs contact") {
  return {
    name,
    type: "contact",
    title: "Contact the docs team",
    description: "A test widget",
    buttonText: "Send",
    fields: ["name", "email", "message"],
    allowedOrigins: ["https://customer.example"],
    active: true
  };
}

async function json(response) {
  const body = await response.json();
  return { response, body };
}

test("auth and widget CRUD are tenant isolated", async () => {
  const app = await setup();
  const unauthorized = await fetch(app.baseUrl + "/api/widgets");
  assert.equal(unauthorized.status, 401);

  const created = await json(await fetch(app.baseUrl + "/api/widgets", {
    method: "POST",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify(widgetInput())
  }));
  assert.equal(created.response.status, 201);
  const widgetId = created.body.data.id;

  const rivalRead = await fetch(app.baseUrl + "/api/widgets/" + widgetId, {
    headers: auth("demo-tenant-b-token")
  });
  assert.equal(rivalRead.status, 404);

  const updated = await json(await fetch(app.baseUrl + "/api/widgets/" + widgetId, {
    method: "PATCH",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Updated safely" })
  }));
  assert.equal(updated.body.data.title, "Updated safely");

  const listed = await json(await fetch(app.baseUrl + "/api/widgets", { headers: auth() }));
  assert.ok(listed.body.data.some((widget) => widget.id === widgetId));

  const deleted = await fetch(app.baseUrl + "/api/widgets/" + widgetId, {
    method: "DELETE",
    headers: auth()
  });
  assert.equal(deleted.status, 204);
});

test("versioned widget delivery has cache headers and CORS", async () => {
  const app = await setup();
  const dashboardPage = await fetch(app.baseUrl + "/dashboard");
  assert.equal(dashboardPage.status, 200);
  assert.match(await dashboardPage.text(), /Lead-capture dashboard/);
  const spec = await fetch(app.baseUrl + "/openapi.yaml");
  assert.equal(spec.status, 200);
  assert.match(await spec.text(), /openapi: 3\.1\.0/);

  const script = await fetch(app.baseUrl + "/assets/widget.v1.js?id=wid_demo_contact");
  assert.equal(script.status, 200);
  assert.match(script.headers.get("cache-control"), /immutable/);
  assert.equal(script.headers.get("access-control-allow-origin"), "*");
  assert.match(await script.text(), /data-flyrank-widget/);

  const config = await json(await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/config"
  ));
  assert.equal(config.response.status, 200);
  assert.match(config.response.headers.get("cache-control"), /max-age=60/);

  const preflight = await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    { method: "OPTIONS", headers: { Origin: "http://localhost:4000" } }
  );
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:4000");
  const blockedPreflight = await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    { method: "OPTIONS", headers: { Origin: "https://evil.example" } }
  );
  assert.equal(blockedPreflight.status, 403);

  const embed = await json(await fetch(
    app.baseUrl + "/api/widgets/wid_demo_contact/embed",
    { headers: auth() }
  ));
  assert.match(embed.body.snippet, /widget\.v1\.js\?id=wid_demo_contact/);
});

test("cross-origin valid submission is stored and dashboarded", async () => {
  const app = await setup({
    providers: [async () => ({ country: "US", city: "Chicago", provider: "provider-a" })]
  });
  const submitted = await json(await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000",
        "X-Forwarded-For": "203.0.113.10",
        "Idempotency-Key": "cross-origin-1"
      },
      body: JSON.stringify({ name: "Ada", email: "ada@example.com", message: "Hello" })
    }
  ));
  assert.equal(submitted.response.status, 201);
  assert.equal(submitted.body.geoProvider, "provider-a");
  assert.equal(submitted.response.headers.get("access-control-allow-origin"), "http://localhost:4000");

  const dashboard = await json(await fetch(
    app.baseUrl + "/api/dashboard/submissions",
    { headers: auth() }
  ));
  assert.equal(dashboard.response.status, 200);
  assert.equal(dashboard.body.data.length, 1);
  assert.equal(dashboard.body.data[0].country, "US");

  const rivalDashboard = await json(await fetch(
    app.baseUrl + "/api/dashboard/submissions",
    { headers: auth("demo-tenant-b-token") }
  ));
  assert.equal(rivalDashboard.body.data.length, 0);
  assert.ok(app.repositories.jobs.getByIdempotency("notify:" + submitted.body.submissionId));
});

test("malformed and oversized payloads return clean 4xx JSON", async () => {
  const app = await setup();
  const malformed = await json(await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:4000" },
      body: "{not-json"
    }
  ));
  assert.equal(malformed.response.status, 400);
  assert.equal(malformed.body.error.code, "invalid_json");

  const invalid = await json(await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000",
        "X-Forwarded-For": "203.0.113.11"
      },
      body: JSON.stringify({ email: "wrong" })
    }
  ));
  assert.equal(invalid.response.status, 422);
  assert.equal(invalid.body.error.code, "invalid_email");

  const oversized = await json(await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000"
      },
      body: JSON.stringify({ email: "a@example.com", message: "x".repeat(40_000) })
    }
  ));
  assert.equal(oversized.response.status, 413);
  assert.equal(oversized.body.error.code, "payload_too_large");
});

test("burst traffic returns 429 while another IP still succeeds", async () => {
  const app = await setup({ config: { rateLimitIpMax: 2, rateLimitWidgetMax: 20 } });
  const submit = (ip, suffix) => fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000",
        "X-Forwarded-For": ip,
        "Idempotency-Key": suffix
      },
      body: JSON.stringify({ email: suffix + "@example.com" })
    }
  );
  assert.equal((await submit("203.0.113.20", "burst-1")).status, 201);
  assert.equal((await submit("203.0.113.20", "burst-2")).status, 201);
  const blocked = await json(await submit("203.0.113.20", "burst-3"));
  assert.equal(blocked.response.status, 429);
  assert.equal(blocked.body.error.code, "rate_limited");
  assert.equal((await submit("203.0.113.21", "legitimate")).status, 201);
});

test("honeypot submissions are accepted but never stored", async () => {
  const app = await setup();
  const response = await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000",
        "X-Forwarded-For": "203.0.113.30"
      },
      body: JSON.stringify({ email: "bot@example.com", website: "https://spam.invalid" })
    }
  );
  assert.equal(response.status, 202);
  assert.equal(app.repositories.submissions.countForWidget("wid_demo_contact"), 0);
});

test("geo provider fallback and total outage both degrade safely", async () => {
  const fallbackApp = await setup({
    providers: [
      async () => { throw new Error("provider A down"); },
      async () => ({ country: "CA", city: "Toronto", provider: "provider-b" })
    ]
  });
  const fallback = await json(await fetch(
    fallbackApp.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000",
        "X-Forwarded-For": "203.0.113.40"
      },
      body: JSON.stringify({ email: "fallback@example.com" })
    }
  ));
  assert.equal(fallback.response.status, 201);
  assert.equal(fallback.body.geoProvider, "provider-b");

  const downApp = await setup({
    providers: [
      async () => { throw new Error("provider A down"); },
      async () => { throw new Error("provider B down"); }
    ]
  });
  const degraded = await json(await fetch(
    downApp.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000",
        "X-Forwarded-For": "203.0.113.41"
      },
      body: JSON.stringify({ email: "degraded@example.com" })
    }
  ));
  assert.equal(degraded.response.status, 201);
  assert.equal(degraded.body.geoProvider, null);
});

test("notification failure never rolls back a stored lead and creates an alert", async () => {
  const app = await setup({
    notification: { send: async () => { throw new Error("mail service down"); } }
  });
  const submitted = await json(await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000",
        "X-Forwarded-For": "203.0.113.50"
      },
      body: JSON.stringify({ email: "stored@example.com" })
    }
  ));
  assert.equal(submitted.response.status, 201);
  assert.equal(app.repositories.submissions.countForWidget("wid_demo_contact"), 1);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    app.db.prepare("UPDATE jobs SET run_at = 0 WHERE status = 'pending'").run();
    assert.equal(await app.worker.processNext(), true);
  }
  const alerts = await json(await fetch(
    app.baseUrl + "/api/dashboard/alerts",
    { headers: auth() }
  ));
  assert.equal(alerts.body.data.length, 1);
  assert.match(alerts.body.data[0].message, /mail service down/);
});

test("idempotency key stores exactly one submission", async () => {
  const app = await setup();
  const submit = () => fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000",
        "X-Forwarded-For": "203.0.113.60",
        "Idempotency-Key": "same-request"
      },
      body: JSON.stringify({ email: "once@example.com" })
    }
  );
  const first = await json(await submit());
  const replay = await json(await submit());
  assert.equal(first.response.status, 201);
  assert.equal(replay.response.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(first.body.submissionId, replay.body.submissionId);
  assert.equal(app.repositories.submissions.countForWidget("wid_demo_contact"), 1);
});

test("malformed percent-encoding in a path is a 400, not a 500", async () => {
  const app = await setup();
  const publicRoute = await json(await fetch(app.baseUrl + "/public/widgets/%E0%A4%A/config"));
  assert.equal(publicRoute.response.status, 400);
  assert.equal(publicRoute.body.error.code, "invalid_path");

  const ownerRoute = await json(await fetch(app.baseUrl + "/api/widgets/%ZZ", { headers: auth() }));
  assert.equal(ownerRoute.response.status, 400);
  assert.equal(ownerRoute.body.error.code, "invalid_path");
});

test("an email longer than 254 characters is rejected, not truncated and stored", async () => {
  const app = await setup();
  const email = "lead@" + "a".repeat(245) + ".example";
  const submitted = await json(await fetch(
    app.baseUrl + "/public/widgets/wid_demo_contact/submissions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:4000",
        "X-Forwarded-For": "203.0.113.40"
      },
      body: JSON.stringify({ email })
    }
  ));
  assert.equal(submitted.response.status, 422);
  assert.equal(submitted.body.error.code, "invalid_email");
  assert.equal(app.repositories.submissions.countForWidget("wid_demo_contact"), 0);
});

test("widget active flag must be a boolean (\"false\" no longer enables the widget)", async () => {
  const app = await setup();
  for (const active of ["false", "no", 0, null]) {
    const created = await json(await fetch(app.baseUrl + "/api/widgets", {
      method: "POST",
      headers: { ...auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ ...widgetInput(), active })
    }));
    assert.equal(created.response.status, 400, "active=" + JSON.stringify(active));
    assert.equal(created.body.error.code, "invalid_active");
  }

  const patched = await json(await fetch(app.baseUrl + "/api/widgets/wid_demo_contact", {
    method: "PATCH",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ active: "false" })
  }));
  assert.equal(patched.response.status, 400);
  assert.equal(app.repositories.widgets.findOwned("wid_demo_contact", app.seeded.tenantA.id).active, true);

  const disabled = await json(await fetch(app.baseUrl + "/api/widgets/wid_demo_contact", {
    method: "PATCH",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ active: false })
  }));
  assert.equal(disabled.response.status, 200);
  assert.equal(disabled.body.data.active, false);
});
