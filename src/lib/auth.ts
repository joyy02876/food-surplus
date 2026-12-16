import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";
import type { Hotel, UserRow } from "./types";

const COOKIE_NAME = "fw_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// Signing key for the self-contained part of the cookie. On multi-instance serverless hosting each
// instance has its own SQLite copy, so a session row created by /api/login may not exist where a
// page renders; the signature lets that instance trust the cookie after checking the user id.
// Set FW_SESSION_SECRET in any real deployment (the demo credentials are public anyway).
const SESSION_SECRET = process.env.FW_SESSION_SECRET || "foodwise-demo-session-signing-key";

export interface PublicUser {
  id: string;
  hotel_id: string;
  email: string;
  name: string;
  role: string;
}

export interface AuthContext {
  user: PublicUser;
  hotel: Hotel;
  tokenHash: string;
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function signSession(token: string, userId: string, expiresAt: number): string {
  const payload = `${token}.${Buffer.from(userId, "utf8").toString("base64url")}.${expiresAt}`;
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

interface ParsedSession {
  token: string;
  userId: string;
  expiresAt: number;
}

function parseSessionCookie(value: string): ParsedSession | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const [token, uidB64, expRaw, sig] = parts;
  if (!/^[0-9a-f]{64}$/.test(token) || !/^[0-9a-f]{64}$/.test(sig)) return null;
  const expiresAt = Number(expRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
  const payload = `${token}.${uidB64}.${expRaw}`;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest();
  const candidate = Buffer.from(sig, "hex");
  if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) return null;
  const userId = Buffer.from(uidB64, "base64url").toString("utf8");
  if (!userId) return null;
  return { token, userId, expiresAt };
}

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const candidate = Buffer.from(hashPassword(password, salt), "hex");
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export async function createSession(userId: string): Promise<void> {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now);
  db.prepare("DELETE FROM session_revocations WHERE revoked_at < ?").run(now - SESSION_TTL_MS);
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    hashToken(token),
    userId,
    expiresAt,
    new Date(now).toISOString(),
  );
  const requestHeaders = await headers();
  const secure = requestHeaders.get("x-forwarded-proto") === "https";
  const store = await cookies();
  store.set(COOKIE_NAME, signSession(token, userId, expiresAt), {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  const parsed = raw ? parseSessionCookie(raw) : null;
  const token = parsed?.token ?? raw?.split(".")[0];
  if (token) {
    const tokenHash = hashToken(token);
    const db = await getDb();
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    db.prepare("INSERT OR REPLACE INTO session_revocations (token_hash, revoked_at) VALUES (?, ?)").run(tokenHash, Date.now());
  }
  store.delete(COOKIE_NAME);
}

interface SessionJoinRow extends PublicUser {
  h_id: string;
  h_name: string;
  h_city: string;
  h_rooms: number;
  scenario_key: string;
  scenario_title: string;
  scenario_note: string;
  daily_budget: number;
  weekly_budget: number;
  buffer_pct: number;
}

const SESSION_USER_SELECT = `SELECT u.id, u.hotel_id, u.email, u.name, u.role, h.id AS h_id, h.name AS h_name, h.city AS h_city,
        h.rooms AS h_rooms, h.scenario_key, h.scenario_title, h.scenario_note,
        h.daily_budget, h.weekly_budget, h.buffer_pct
 FROM users u JOIN hotels h ON h.id = u.hotel_id`;

function toAuthContext(row: SessionJoinRow, tokenHash: string): AuthContext {
  return {
    user: { id: row.id, hotel_id: row.hotel_id, email: row.email, name: row.name, role: row.role },
    hotel: {
      id: row.h_id,
      name: row.h_name,
      city: row.h_city,
      rooms: row.h_rooms,
      scenario_key: row.scenario_key,
      scenario_title: row.scenario_title,
      scenario_note: row.scenario_note,
      daily_budget: row.daily_budget,
      weekly_budget: row.weekly_budget,
      buffer_pct: row.buffer_pct,
    },
    tokenHash,
  };
}

/** Resolves the signed-in user + their hotel purely from the session cookie. */
export async function getSessionUser(): Promise<AuthContext | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  if (!raw) return null;
  const parsed = parseSessionCookie(raw);
  if (!parsed) return null;
  const tokenHash = hashToken(parsed.token);
  const db = await getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.hotel_id, u.email, u.name, u.role, h.id AS h_id, h.name AS h_name, h.city AS h_city,
              h.rooms AS h_rooms, h.scenario_key, h.scenario_title, h.scenario_note,
              h.daily_budget, h.weekly_budget, h.buffer_pct
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN hotels h ON h.id = u.hotel_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(tokenHash, Date.now()) as unknown as SessionJoinRow | undefined;
  if (row) return toAuthContext(row, tokenHash);
  // No session row on this instance: either it was logged out (revocation recorded here) or this
  // serverless instance never saw the login (its own seeded copy). The HMAC signature already
  // proved the cookie was issued by this app for an unexpired session; bind it to the user row.
  const revoked = db.prepare("SELECT 1 AS x FROM session_revocations WHERE token_hash = ?").get(tokenHash);
  if (revoked) return null;
  const fallback = db.prepare(`${SESSION_USER_SELECT} WHERE u.id = ?`).get(parsed.userId) as unknown as SessionJoinRow | undefined;
  if (!fallback) return null;
  return toAuthContext(fallback, tokenHash);
}

/** For API routes: returns null when unauthenticated (caller responds 401). */
export async function requireApiUser(): Promise<AuthContext | null> {
  return getSessionUser();
}

/** For pages: redirects to /login when unauthenticated. */
export async function requirePageUser(): Promise<AuthContext> {
  const auth = await getSessionUser();
  if (!auth) redirect("/login");
  return auth;
}

export async function authenticate(email: string, password: string): Promise<PublicUser | null> {
  const db = await getDb();
  const row = db
    .prepare("SELECT id, hotel_id, email, name, role, password_hash, password_salt FROM users WHERE lower(email) = lower(?)")
    .get(email.trim()) as UserRow | undefined;
  if (!row) {
    // burn similar time so unknown emails are not trivially distinguishable
    hashPassword(password, "00000000000000000000000000000000");
    return null;
  }
  if (!verifyPassword(password, row.password_hash, row.password_salt)) return null;
  return { id: row.id, hotel_id: row.hotel_id, email: row.email, name: row.name, role: row.role };
}
