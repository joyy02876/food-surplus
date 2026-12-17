import { NextResponse } from "next/server";
import { authenticate, createSession } from "@/lib/auth";
import { readJson, fail } from "@/lib/api";
import { getDb } from "@/lib/db";
import { pushSnapshot } from "@/lib/state-sync";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = typeof body.email === "string" ? body.email.trim().slice(0, 200) : "";
    const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
    if (!email || !password) return fail("Email and password are required.", 400);
    const user = await authenticate(email, password);
    if (!user) return fail("Invalid email or password.", 401);
    await createSession(user.id);
    const db = await getDb();
    const hotel = db
      .prepare("SELECT id, name, city, rooms, scenario_key, scenario_title, scenario_note, daily_budget, weekly_budget, buffer_pct FROM hotels WHERE id = ?")
      .get(user.hotel_id);
    await pushSnapshot(db);
    return NextResponse.json({ ok: true, user, hotel });
  } catch (error) {
    console.error("[api/login] failed:", error instanceof Error ? error.message : "unknown error");
    return fail("Sign-in failed. Please try again.", 500);
  }
}
