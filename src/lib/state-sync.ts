import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

// Serverless hosts (Vercel) spin up several instances, each with its own ephemeral SQLite file.
// To keep registrations, approvals and settings consistent across them, the whole database is
// stored as a private Vercel Blob snapshot: every instance pulls it at the start of a request and
// the instance that handled a write pushes a fresh snapshot before its response is sent.
const BLOB_PATHNAME = process.env.FW_STATE_BLOB_PATH || "state/foodwise.db";
export const TMP_DB_FILE = path.join(os.tmpdir(), "foodwise-demo.db");

interface SyncStore {
  etag: string | null;
  requestKey: string | null;
  chain: Promise<void>;
}

const globalStore = globalThis as unknown as { __fwBlobSync?: SyncStore };
const store: SyncStore = (globalStore.__fwBlobSync ??= { etag: null, requestKey: null, chain: Promise.resolve() });

export function blobStateEnabled(): boolean {
  if (process.env.FW_STATE_BLOB === "0") return false;
  if (process.env.FW_STATE_BLOB === "1") return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_OIDC_TOKEN);
  return process.env.VERCEL === "1" && Boolean(process.env.BLOB_READ_WRITE_TOKEN || (process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN));
}

function authOptions(): { token?: string } {
  return process.env.BLOB_READ_WRITE_TOKEN ? { token: process.env.BLOB_READ_WRITE_TOKEN } : {};
}

export type PullOutcome = "changed" | "unchanged" | "missing" | "error";

/** Downloads the shared snapshot into the temp SQLite file when it differs from the last one seen. */
export async function pullSnapshotIfChanged(): Promise<PullOutcome> {
  if (!blobStateEnabled()) return "unchanged";
  try {
    const { get } = await import("@vercel/blob");
    const result = await get(BLOB_PATHNAME, {
      access: "private",
      useCache: false,
      ...(store.etag ? { ifNoneMatch: store.etag } : {}),
      ...authOptions(),
    });
    if (!result) {
      store.etag = null;
      return "missing";
    }
    if (result.statusCode === 304) return "unchanged";
    const buffer = Buffer.from(await new Response(result.stream).arrayBuffer());
    if (buffer.length < 100 || buffer.subarray(0, 15).toString("latin1") !== "SQLite format 3") {
      console.error("[state-sync] snapshot is not a SQLite database; ignoring it");
      return "error";
    }
    const incoming = `${TMP_DB_FILE}.${process.pid}.${Date.now()}.incoming`;
    await fs.writeFile(incoming, buffer);
    await fs.rm(`${TMP_DB_FILE}-journal`, { force: true }).catch(() => {});
    await fs.rm(`${TMP_DB_FILE}-wal`, { force: true }).catch(() => {});
    await fs.rm(`${TMP_DB_FILE}-shm`, { force: true }).catch(() => {});
    await fs.rename(incoming, TMP_DB_FILE);
    store.etag = result.blob.etag ?? null;
    return "changed";
  } catch (error) {
    console.error("[state-sync] pull failed:", error instanceof Error ? error.message : "unknown error");
    return "error";
  }
}

let snapCounter = 0;

/** Uploads a consistent copy of the live database so other instances and cold starts see it. */
export function pushSnapshot(handle: DatabaseSync): Promise<void> {
  if (!blobStateEnabled()) return Promise.resolve();
  const run = async () => {
    try {
      const { put, head } = await import("@vercel/blob");
      const snap = path.join(os.tmpdir(), `fw-snapshot-${process.pid}-${Date.now()}-${snapCounter++}.db`);
      handle.exec(`VACUUM INTO '${snap.replace(/'/g, "''")}'`);
      const buffer = await fs.readFile(snap);
      await fs.rm(snap, { force: true }).catch(() => {});
      await put(BLOB_PATHNAME, buffer, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/octet-stream",
        ...authOptions(),
      });
      try {
        const meta = await head(BLOB_PATHNAME, authOptions());
        store.etag = meta.etag ?? null;
      } catch {
        store.etag = null;
      }
    } catch (error) {
      console.error("[state-sync] push failed:", error instanceof Error ? error.message : "unknown error");
    }
  };
  const next = store.chain.then(run, run);
  store.chain = next.catch(() => {});
  return next;
}
