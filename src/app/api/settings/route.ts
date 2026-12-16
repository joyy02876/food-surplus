import { NextResponse } from "next/server";
import { getDb, resetDemoData } from "@/lib/db";
import { destroySession } from "@/lib/auth";
import { recordActivity } from "@/lib/proposals";
import type { Hotel } from "@/lib/types";
import { fail, numField, readJson, withUser } from "@/lib/api";

export async function POST(request: Request) {
  return withUser(async ({ user, hotel }) => {
    const body = await readJson(request);
    if (body.action === "reset") {
      await resetDemoData();
      await destroySession();
      return NextResponse.json({ ok: true, reset: true, message: "Demo data reset to the seeded state. Please sign in again." });
    }

    const db = await getDb();
    const dailyBudget = body.dailyBudget === undefined ? hotel.daily_budget : numField(body.dailyBudget);
    const weeklyBudget = body.weeklyBudget === undefined ? hotel.weekly_budget : numField(body.weeklyBudget);
    const bufferPct = body.bufferPct === undefined ? hotel.buffer_pct : numField(body.bufferPct);
    if (dailyBudget === null || dailyBudget < 100 || dailyBudget > 10_000_000) return fail("Daily budget must be between AED 100 and AED 10,000,000.");
    if (weeklyBudget === null || weeklyBudget < 500 || weeklyBudget > 50_000_000) return fail("Weekly budget must be between AED 500 and AED 50,000,000.");
    if (bufferPct === null || bufferPct < 0 || bufferPct > 0.5) return fail("Safety buffer must be between 0% and 50%.");

    const roundedDaily = Math.round(dailyBudget * 100) / 100;
    const roundedWeekly = Math.round(weeklyBudget * 100) / 100;
    const roundedBuffer = Math.round(bufferPct * 1000) / 1000;
    db.prepare("UPDATE hotels SET daily_budget = ?, weekly_budget = ?, buffer_pct = ? WHERE id = ?").run(roundedDaily, roundedWeekly, roundedBuffer, hotel.id);
    recordActivity(
      db,
      hotel.id,
      "settings",
      `${user.name} updated settings — daily budget AED ${roundedDaily.toFixed(2)}, weekly budget AED ${roundedWeekly.toFixed(2)}, safety buffer ${(roundedBuffer * 100).toFixed(0)}%.`,
    );
    const updated = db
      .prepare("SELECT id, name, city, rooms, scenario_key, scenario_title, scenario_note, daily_budget, weekly_budget, buffer_pct FROM hotels WHERE id = ?")
      .get(hotel.id) as unknown as Hotel;
    return NextResponse.json({ ok: true, hotel: updated, message: "Settings saved." });
  });
}
