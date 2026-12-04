import { promises as fs } from "node:fs";
import path from "node:path";
import { buildSeedDB } from "./seed";
import type { DB } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "db.json");

let memoryDB: DB | null = null;
let fsWritable = true;

function clone(db: DB): DB {
  return JSON.parse(JSON.stringify(db)) as DB;
}

async function writeDB(db: DB): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = path.join(DATA_DIR, `.db-${process.pid}-${Date.now()}.json`);
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), "utf8");
  await fs.rename(tmp, DB_PATH);
}

async function persist(db: DB): Promise<void> {
  if (!fsWritable) {
    memoryDB = clone(db);
    return;
  }
  try {
    await writeDB(db);
    memoryDB = clone(db);
  } catch {
    fsWritable = false;
    console.warn("[FoodWise] data/ is not writable; using in-memory demo store.");
    memoryDB = clone(db);
  }
}

async function loadOrSeed(): Promise<DB> {
  if (!fsWritable && memoryDB) {
    return clone(memoryDB);
  }
  try {
    const raw = await fs.readFile(DB_PATH, "utf8");
    const parsed = JSON.parse(raw) as DB;
    memoryDB = clone(parsed);
    return parsed;
  } catch {
    if (memoryDB && !fsWritable) return clone(memoryDB);
    const db = buildSeedDB();
    await persist(db);
    return db;
  }
}

let chain: Promise<unknown> = Promise.resolve();

export async function readDB(): Promise<DB> {
  return loadOrSeed();
}

export function mutateDB<T>(fn: (db: DB) => T): Promise<T> {
  const run = chain.then(async () => {
    const db = await loadOrSeed();
    const result = fn(db);
    await persist(db);
    return result;
  });
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function resetDB(): Promise<void> {
  const run = chain.then(async () => {
    const db = buildSeedDB();
    await persist(db);
  });
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
