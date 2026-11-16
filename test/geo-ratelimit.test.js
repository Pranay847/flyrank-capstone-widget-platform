import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { RateLimitRepository } from "../src/repositories/rate-limit-repository.js";
import { GeoService } from "../src/services/geo-service.js";

const live = { geoProviderAMode: "live", geoProviderBMode: "live" };

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const match = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
    if (!match) throw new Error("unexpected url " + url);
    const { status = 200, body } = match[1];
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { impl, calls };
}

test("live provider A success is parsed and IP is URL-encoded", async () => {
  const { impl, calls } = fakeFetch({
    "http://ip-api.com/": { body: { status: "success", country: "Peru", city: "Lima" } }
  });
  const result = await new GeoService(live, impl).locate("2001:db8::1");
  assert.deepEqual(result, { country: "Peru", city: "Lima", provider: "provider-a" });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes("2001%3Adb8%3A%3A1"));
});

test("provider A status=fail and HTTP error both fall back to provider B", async () => {
  for (const a of [{ body: { status: "fail" } }, { status: 503, body: {} }]) {
    const { impl, calls } = fakeFetch({
      "http://ip-api.com/": a,
      "https://ipapi.co/": { body: { country_name: "Japan", city: "Osaka" } }
    });
    const result = await new GeoService(live, impl).locate("198.51.100.7");
    assert.deepEqual(result, { country: "Japan", city: "Osaka", provider: "provider-b" });
    assert.equal(calls.length, 2);
  }
});

test("provider B error flag and empty results yield null", async () => {
  const { impl } = fakeFetch({
    "http://ip-api.com/": { body: { status: "success" } },
    "https://ipapi.co/": { body: { error: true, reason: "Reserved IP" } }
  });
  assert.equal(await new GeoService(live, impl).locate("10.0.0.1"), null);
});

test("down mode never calls fetch; mock mode returns canned provider-a", async () => {
  const { impl, calls } = fakeFetch({});
  const down = new GeoService({ geoProviderAMode: "down", geoProviderBMode: "down" }, impl);
  assert.equal(await down.locate("1.2.3.4"), null);
  const mock = new GeoService({ geoProviderAMode: "mock", geoProviderBMode: "down" }, impl);
  assert.equal((await mock.locate("1.2.3.4")).provider, "provider-a");
  assert.equal(calls.length, 0);
});

test("rate limit counts within a window, refuses past limit, resets on next window", () => {
  const repo = new RateLimitRepository(openDatabase(":memory:"));
  const t0 = 120_000; // aligned to a 60s window
  assert.deepEqual(repo.consume("ip:a", 2, 60, t0),
    { allowed: true, limit: 2, remaining: 1, resetAt: 180_000 });
  assert.equal(repo.consume("ip:a", 2, 60, t0 + 59_999).remaining, 0);
  const third = repo.consume("ip:a", 2, 60, t0 + 30_000);
  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);
  const next = repo.consume("ip:a", 2, 60, t0 + 60_000);
  assert.deepEqual(next, { allowed: true, limit: 2, remaining: 1, resetAt: 240_000 });
});

test("rate limit keys are independent", () => {
  const repo = new RateLimitRepository(openDatabase(":memory:"));
  repo.consume("ip:a", 1, 60, 0);
  assert.equal(repo.consume("ip:a", 1, 60, 1).allowed, false);
  assert.equal(repo.consume("ip:b", 1, 60, 1).allowed, true);
});
