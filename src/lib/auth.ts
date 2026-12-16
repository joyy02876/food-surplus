import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";
import type { Hotel, UserRow } from "./types";

const COOKIE_NAME = "fw_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    hashToken(token),
    userId,
    expiresAt,
    new Date(now).toISOString(),
  );
  const requestHeaders = await headers();
  const secure = requestHeaders.get("x-forwarded-proto") === "https";
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token) {
    const db = await getDb();
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }
  store.delete(COOKIE_NAME);
}

/** Resolves the signed-in user + their hotel purely from the session cookie. */
export async function getSessionUser(): Promise<AuthContext | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const tokenHash = hashToken(token);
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
    .get(tokenHash, Date.now()) as
    | (PublicUser & {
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
      })
    | undefined;
  if (!row) return null;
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
