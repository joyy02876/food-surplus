import { NextResponse } from "next/server";
import { resetDB } from "@/lib/store";

export async function POST() {
  try {
    await resetDB();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not reset the demo database." }, { status: 500 });
  }
}
