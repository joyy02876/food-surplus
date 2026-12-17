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
  chain: Promise<void>;
}

const globalStore = globalThis as unknown as { __fwBlobSync?: SyncStore };
const store: SyncStore = (globalStore.__fwBlobSync ??= { etag: null, chain: Promise.resolve() });

export function blobStateEnabled(): boolean {
  if (process.env.FW_STATE_BLOB === "0") return false;
  if (process.env.FW_STATE_BLOB === "1") return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_OIDC_TOKEN);
  return process.env.VERCEL === "1" && Boolean(process.env.BLOB_READ_WRITE_TOKEN || (process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN));
}

function authOptions(): { token?: string } {
  return process.env.BLOB_READ_WRITE_TOKEN ? { token: process.env.BLOB_READ_WRITE_TOKEN } : {};
}

// `get()` reports weak ETags (W/"abc") while `put()`/`head()` report the bare hash.
function toWeakEtag(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const bare = raw.replace(/^W\//, "").replace(/^"|"$/g, "");
  return bare ? `W/"${bare}"` : null;
}

export type SnapshotCheck =
  | { status: "changed"; bytes: Uint8Array }
  | { status: "unchanged" }
  | { status: "missing" }
  | { status: "error" };

/** Fetches the shared snapshot when its ETag differs from the one already applied. */
export async function fetchSnapshotIfChanged(): Promise<SnapshotCheck> {
  if (!blobStateEnabled()) return { status: "unchanged" };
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
      return { status: "missing" };
    }
    if (result.statusCode === 304) return { status: "unchanged" };
    const bytes = new Uint8Array(await new Response(result.stream).arrayBuffer());
    if (bytes.byteLength < 100 || Buffer.from(bytes.subarray(0, 15)).toString("latin1") !== "SQLite format 3") {
      console.error("[state-sync] snapshot is not a SQLite database; ignoring it");
      return { status: "error" };
    }
    store.etag = toWeakEtag(result.blob.etag) ?? store.etag;
    return { status: "changed", bytes };
  } catch (error) {
    console.error("[state-sync] pull failed:", error instanceof Error ? error.message : "unknown error");
    return { status: "error" };
  }
}

/** Lets the next fetch try again in full (used when applying a downloaded snapshot failed). */
export function invalidateSnapshotEtag(): void {
  store.etag = null;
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
      const uploaded = await put(BLOB_PATHNAME, buffer, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/octet-stream",
        ...authOptions(),
      });
      let etag = toWeakEtag((uploaded as { etag?: string }).etag);
      if (!etag) {
        try {
          etag = toWeakEtag((await head(BLOB_PATHNAME, authOptions())).etag);
        } catch {
          etag = null;
        }
      }
      store.etag = etag;
    } catch (error) {
      console.error("[state-sync] push failed:", error instanceof Error ? error.message : "unknown error");
    }
  };
  const next = store.chain.then(run, run);
  store.chain = next.catch(() => {});
  return next;
}
