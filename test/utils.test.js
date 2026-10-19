import assert from "node:assert/strict";
import { test } from "node:test";
import { hash, id, nowIso, parseJson, safeHashEqual, sanitizeText } from "../src/utils.js";

test("id prefixes a dashless uuid and never repeats", () => {
  const first = id("sub");
  assert.match(first, /^sub_[0-9a-f]{32}$/);
  assert.notEqual(first, id("sub"));
});

test("nowIso returns a parseable UTC ISO timestamp", () => {
  const value = nowIso();
  assert.match(value, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(new Date(value).toISOString(), value);
});

test("hash is sha256 hex and stringifies non-string input", () => {
  assert.equal(hash("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(hash(42), hash("42"));
});

test("safeHashEqual matches only the stored hash and rejects malformed digests", () => {
  const stored = hash("secret-key");
  assert.equal(safeHashEqual("secret-key", stored), true);
  assert.equal(safeHashEqual("other-key", stored), false);
  assert.equal(safeHashEqual("secret-key", stored.slice(0, 32)), false);
  assert.equal(safeHashEqual("secret-key", "not-hex"), false);
  assert.equal(safeHashEqual("secret-key", ""), false);
});

test("parseJson returns the fallback instead of throwing", () => {
  assert.deepEqual(parseJson('{"a":1}'), { a: 1 });
  assert.equal(parseJson("{broken"), null);
  assert.deepEqual(parseJson("{broken", []), []);
  assert.equal(parseJson(undefined, "fallback"), "fallback");
});

test("sanitizeText trims, truncates, and blanks non-strings", () => {
  assert.equal(sanitizeText("  hello  ", 10), "hello");
  assert.equal(sanitizeText("  abcdefgh", 3), "abc");
  assert.equal(sanitizeText(null, 10), "");
  assert.equal(sanitizeText(123, 10), "");
  assert.equal(sanitizeText({ toString: () => "x" }, 10), "");
});
