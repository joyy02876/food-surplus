import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Password hashing uses Node's built-in scrypt — no native dependency, works in
// the Node runtime (route handlers / server components).
const KEY_LENGTH = 64;
const SCHEME = "scrypt";

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, KEY_LENGTH).toString("hex");
  return `${SCHEME}:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split(":");
  if (scheme !== SCHEME || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const candidate = scryptSync(password, salt, KEY_LENGTH);
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}
