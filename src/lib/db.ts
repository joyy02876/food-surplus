import { DatabaseSync } from "node:sqlite";
import { promises as fs } from "node:fs";
import * as fsSync from "node:fs";
import path from "node:path";
import { seedDatabase } from "./seed";
import { blobStateEnabled, fetchSnapshotIfChanged, invalidateSnapshotEtag, pushSnapshot, TMP_DB_FILE } from "./state-sync";

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS hotels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  rooms INTEGER NOT NULL,
  scenario_key TEXT NOT NULL,
  scenario_title TEXT NOT NULL,
  scenario_note TEXT NOT NULL,
  daily_budget REAL NOT NULL,
  weekly_budget REAL NOT NULL,
  buffer_pct REAL NOT NULL DEFAULT 0.06
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  hotel_id TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS session_revocations (
  token_hash TEXT PRIMARY KEY,
  revoked_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS hotel_setup (
  hotel_id TEXT PRIMARY KEY,
  completed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  hotel_id TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  lead_days INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ingredients (
  id TEXT PRIMARY KEY,
  hotel_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  stock_qty REAL NOT NULL,
  unit_price REAL NOT NULL,
  supplier_id TEXT NOT NULL,
  expires_on TEXT NOT NULL,
  min_stock REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  hotel_id TEXT NOT NULL,
  name TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  course TEXT NOT NULL,
  note TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS recipe_items (
  recipe_id TEXT NOT NULL,
  ingredient_id TEXT NOT NULL,
  qty REAL NOT NULL,
  PRIMARY KEY (recipe_id, ingredient_id)
);
CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY,
  hotel_id TEXT NOT NULL,
  date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  expected_guests INTEGER NOT NULL,
  actual_guests INTEGER,
  status TEXT NOT NULL,
  UNIQUE (hotel_id, date, meal_type)
);
CREATE TABLE IF NOT EXISTS production (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hotel_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  guests INTEGER NOT NULL,
  produced REAL NOT NULL,
  consumed REAL NOT NULL,
  discarded REAL NOT NULL,
  source TEXT NOT NULL DEFAULT 'history',
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plan_entries (
  id TEXT PRIMARY KEY,
  hotel_id TEXT NOT NULL,
  date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  guests INTEGER NOT NULL,
  portions REAL NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  UNIQUE (hotel_id, date, meal_type, recipe_id)
);
CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  hotel_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  why TEXT NOT NULL,
  payload TEXT NOT NULL,
  original_cost REAL,
  optimized_cost REAL,
  savings REAL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT,
  decision_note TEXT
);
CREATE TABLE IF NOT EXISTS agent_logs (
  id TEXT PRIMARY KEY,
  hotel_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  question TEXT NOT NULL,
  tools TEXT NOT NULL,
  answer TEXT NOT NULL,
  mode TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY,
  hotel_id TEXT NOT NULL,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_prod_hotel_date ON production (hotel_id, date);
CREATE INDEX IF NOT EXISTS idx_plan_hotel_date ON plan_entries (hotel_id, date);
CREATE INDEX IF NOT EXISTS idx_proposals_hotel ON proposals (hotel_id, created_at);
`;

let db: DatabaseSync | null = null;
let probedPath: string | null = null;
let usingMemory = false;
let syncedRequestKey: string | null = null;

function tryOpen(file: string): DatabaseSync | null {
  try {
    const handle = new DatabaseSync(file);
    handle.exec("PRAGMA busy_timeout = 4000;");
    handle.exec("CREATE TABLE IF NOT EXISTS _probe (x INTEGER); DROP TABLE IF EXISTS _probe;");
    return handle;
  } catch {
    return null;
  }
}

async function openDatabase(): Promise<DatabaseSync> {
  const localDir = path.join(process.cwd(), "data");
  const localFile = path.join(localDir, "foodwise.db");
  try {
    await fs.mkdir(localDir, { recursive: true });
    const handle = tryOpen(localFile);
    if (handle) {
      probedPath = localFile;
      return handle;
    }
  } catch {
    // directory not creatable (read-only deployment filesystem) — fall through
  }
  const tmp = tryOpen(TMP_DB_FILE);
  if (tmp) {
    probedPath = TMP_DB_FILE;
    return tmp;
  }
  usingMemory = true;
  probedPath = ":memory:";
  return new DatabaseSync(":memory:");
}

/** Blob-synced mode always owns the temp file, even if the local data/ folder happens to be writable. */
function openTempDatabase(): DatabaseSync {
  const tmp = tryOpen(TMP_DB_FILE);
  if (tmp) {
    probedPath = TMP_DB_FILE;
    return tmp;
  }
  usingMemory = true;
  probedPath = ":memory:";
  return new DatabaseSync(":memory:");
}

function ensureSchemaAndSeed(handle: DatabaseSync): void {
  handle.exec(SCHEMA);
  const row = handle.prepare("SELECT COUNT(*) AS n FROM hotels").get() as { n: number };
  if (row.n === 0) {
    handle.exec("BEGIN IMMEDIATE");
    try {
      const again = handle.prepare("SELECT COUNT(*) AS n FROM hotels").get() as { n: number };
      if (again.n === 0) seedDatabase(handle);
      handle.exec("COMMIT");
    } catch (error) {
      handle.exec("ROLLBACK");
      throw error;
    }
  }
  // Databases created before self-service onboarding existed: the seeded demo hotels are complete.
  handle.exec(
    "INSERT OR IGNORE INTO hotel_setup (hotel_id, completed_at) SELECT id, '2026-12-03T00:00:00.000Z' FROM hotels WHERE scenario_key IN ('overproduction', 'volatile', 'budget')",
  );
}

async function currentRequestKey(): Promise<string> {
  try {
    const { headers } = await import("next/headers");
    return (await headers()).get("x-vercel-id") ?? "no-request-id";
  } catch {
    return "no-request-id";
  }
}

const SYNC_TABLES = [
  "hotels", "users", "sessions", "session_revocations", "hotel_setup", "suppliers", "ingredients",
  "recipes", "recipe_items", "services", "production", "plan_entries", "proposals", "agent_logs", "activity",
];

/** Copies a downloaded snapshot into the already-open connection without replacing the handle. */
function applySnapshotCopy(handle: DatabaseSync, bytes: Uint8Array): void {
  const incoming = `${TMP_DB_FILE}.${process.pid}.${Date.now()}.incoming`;
  fsSync.writeFileSync(incoming, bytes);
  try {
    handle.exec(`ATTACH DATABASE '${incoming.replace(/'/g, "''")}' AS incoming_snap`);
    try {
      handle.exec("BEGIN IMMEDIATE");
      try {
        for (const table of SYNC_TABLES) {
          handle.exec(`DELETE FROM main.${table}; INSERT INTO main.${table} SELECT * FROM incoming_snap.${table};`);
        }
        handle.exec("COMMIT");
      } catch (error) {
        handle.exec("ROLLBACK");
        throw error;
      }
    } finally {
      try {
        handle.exec("DETACH DATABASE incoming_snap");
      } catch {
        // attachment already released by rollback
      }
    }
  } finally {
    try {
      fsSync.rmSync(incoming, { force: true });
    } catch {
      // temp file cleanup only
    }
  }
}

/** Cold start in blob mode: materialise the snapshot as the temp SQLite file before opening it. */
async function writeSnapshotFile(bytes: Uint8Array): Promise<void> {
  const incoming = `${TMP_DB_FILE}.${process.pid}.${Date.now()}.incoming`;
  await fs.writeFile(incoming, bytes);
  await fs.rm(`${TMP_DB_FILE}-journal`, { force: true }).catch(() => {});
  await fs.rm(`${TMP_DB_FILE}-wal`, { force: true }).catch(() => {});
  await fs.rm(`${TMP_DB_FILE}-shm`, { force: true }).catch(() => {});
  await fs.rename(incoming, TMP_DB_FILE);
}

let syncInflight: Promise<void> | null = null;

async function performSync(requestKey: string): Promise<void> {
  const check = await fetchSnapshotIfChanged();
  if (check.status === "changed") {
    try {
      if (db) applySnapshotCopy(db, check.bytes);
      else await writeSnapshotFile(check.bytes);
    } catch (error) {
      invalidateSnapshotEtag();
      console.error("[state-sync] apply failed:", error instanceof Error ? error.message : "unknown error");
    }
  }
  if (!db) {
    const handle = openTempDatabase();
    ensureSchemaAndSeed(handle);
    db = handle;
    if (check.status === "missing") await pushSnapshot(db);
  }
  syncedRequestKey = requestKey;
}

/** In blob mode, pulls the shared snapshot once per request (concurrent renders wait on one sync). */
async function ensureBlobSynced(requestKey: string): Promise<void> {
  if (db && requestKey === syncedRequestKey) return;
  if (syncInflight) {
    await syncInflight;
    if (db && requestKey === syncedRequestKey) return;
  }
  const task = performSync(requestKey);
  const gate = task.catch(() => {});
  syncInflight = gate;
  try {
    await task;
  } finally {
    if (syncInflight === gate) syncInflight = null;
  }
}

/** True when the SQLite file is writable on disk (local dev / VM with a volume). */
export function isPersistent(): boolean {
  return probedPath !== null && probedPath !== ":memory:";
}

export function dbLocation(): string {
  return probedPath ?? "(not opened)";
}

export async function getDb(): Promise<DatabaseSync> {
  if (!blobStateEnabled()) {
    if (db) return db;
    const handle = await openDatabase();
    ensureSchemaAndSeed(handle);
    db = handle;
    return db;
  }
  await ensureBlobSynced(await currentRequestKey());
  if (!db) {
    // Only reachable if a sync threw before opening the temp file — fall back to an offline open.
    const handle = openTempDatabase();
    ensureSchemaAndSeed(handle);
    db = handle;
  }
  return db;
}

/** Drops all demo data and re-seeds. Used by the Settings "reset demo data" control. */
export async function resetDemoData(): Promise<void> {
  const handle = await getDb();
  handle.exec("BEGIN IMMEDIATE");
  try {
    handle.exec(`
      DELETE FROM recipe_items; DELETE FROM production; DELETE FROM plan_entries;
      DELETE FROM proposals; DELETE FROM agent_logs; DELETE FROM activity;
      DELETE FROM sessions; DELETE FROM session_revocations; DELETE FROM services; DELETE FROM recipes;
      DELETE FROM ingredients; DELETE FROM suppliers; DELETE FROM hotel_setup; DELETE FROM users; DELETE FROM hotels;
    `);
    seedDatabase(handle);
    handle.exec("COMMIT");
  } catch (error) {
    handle.exec("ROLLBACK");
    throw error;
  }
}

export { usingMemory };
