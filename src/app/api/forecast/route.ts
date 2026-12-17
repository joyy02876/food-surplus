import { NextResponse } from "next/server";
import { addDays, DEMO_TODAY, isIsoDate, parseMeal } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { forecastService } from "@/lib/forecast";
import { fail, numField, withUser } from "@/lib/api";

export async function GET(request: Request) {
  return withUser(async ({ hotel }) => {
    const url = new URL(request.url);
    const date = url.searchParams.get("date") ?? addDays(DEMO_TODAY, 1);
    const mealType = parseMeal(url.searchParams.get("meal") ?? url.searchParams.get("mealType"));
    if (!isIsoDate(date)) return fail("A valid date (YYYY-MM-DD) is required.");
    if (!mealType) return fail("Meal type must be Breakfast, Lunch or Dinner.");
    const guestsRaw = url.searchParams.get("guests");
    const guests = guestsRaw ? numField(guestsRaw) : null;
    if (guests !== null && (!Number.isInteger(guests) || guests < 1 || guests > 20000)) {
      return fail("Guest count must be a whole number between 1 and 20,000.");
    }
    const bufferRaw = url.searchParams.get("buffer");
    const bufferPct = bufferRaw ? numField(bufferRaw) : null;
    if (bufferPct !== null && (bufferPct < 0 || bufferPct > 0.5)) return fail("Safety buffer must be between 0% and 50%.");
    const db = await getDb();
    const forecast = forecastService(db, hotel, date, mealType, {
      ...(guests !== null ? { expectedGuests: guests } : {}),
      ...(bufferPct !== null ? { bufferPct } : {}),
    });
    return NextResponse.json(forecast);
  }, { readOnly: true });
}
