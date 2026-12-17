import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { pushSnapshot } from "@/lib/state-sync";

export async function POST() {
  await destroySession();
  await pushSnapshot(await getDb());
  return NextResponse.json({ ok: true });
}
