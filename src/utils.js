import { createHash, randomUUID, timingSafeEqual } from "node:crypto";

export function id(prefix) {
  return prefix + "_" + randomUUID().replaceAll("-", "");
}

export function nowIso() {
  return new Date().toISOString();
}

export function hash(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

export function safeHashEqual(left, right) {
  const a = Buffer.from(hash(left), "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseJson(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function sanitizeText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

