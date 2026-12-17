import os from "node:os";
import { NextResponse } from "next/server";
import { DEMO_TODAY } from "@/lib/dates";
import { dbLocation, getDb, isPersistent } from "@/lib/db";
import { blobStateEnabled } from "@/lib/state-sync";
import { liveModeConfigured } from "@/lib/agent";

export async function GET() {
  await getDb();
  const location = dbLocation();
  const blobMode = blobStateEnabled();
  const storage = blobMode
    ? "blob-snapshot"
    : location === ":memory:"
      ? "memory"
      : location.startsWith(os.tmpdir())
        ? "temp-file"
        : "local-file";
  return NextResponse.json({
    ok: true,
    app: "FoodWise AI",
    version: "2.0.0",
    demoToday: DEMO_TODAY,
    persistent: blobMode ? true : isPersistent() && storage === "local-file",
    storage,
    aiMode: liveModeConfigured() ? "live-ai-configured" : "deterministic-fallback",
  });
}
