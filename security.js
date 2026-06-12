import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function secureEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function fingerprint(value) {
  if (!value) return null;
  return createHash("sha256").update(String(value)).digest("hex").slice(0, 12);
}

export function tokenHash(value) {
  return createHash("sha256").update(String(value || "")).digest("hex");
}

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function bearerToken(headers) {
  const authorization = headers.authorization || "";
  return authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null;
}
