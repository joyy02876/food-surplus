import { NextResponse } from "next/server";
import { isIsoDate, parseMeal } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { optimizeMenuBudget } from "@/lib/optimizer";
import { fail, numField, readJson, withUser } from "@/lib/api";

export async function POST(request: Request) {
  return withUser(async ({ hotel }) => {
    const body = await readJson(request);
    const date = typeof body.date === "string" ? body.date : "";
    const mealType = parseMeal(body.mealType);
    const guests = numField(body.guests);
    const budget = numField(body.budget);
    const bufferPct = body.bufferPct === undefined || body.bufferPct === null ? null : numField(body.bufferPct);
    if (!isIsoDate(date)) return fail("A valid date (YYYY-MM-DD) is required.");
    if (!mealType) return fail("Meal type must be Breakfast, Lunch or Dinner.");
    if (guests === null || !Number.isInteger(guests) || guests < 1 || guests > 20000) {
      return fail("Guest count must be a whole number between 1 and 20,000.");
    }
    if (budget === null || budget <= 0 || budget > 10_000_000) return fail("Budget must be a positive number in AED.");
    if (bufferPct !== null && (bufferPct < 0 || bufferPct > 0.5)) return fail("Safety buffer must be between 0% and 50%.");
    const db = await getDb();
    const result = optimizeMenuBudget(db, hotel, {
      date,
      mealType,
      guests,
      budget: Math.round(budget * 100) / 100,
      ...(bufferPct !== null ? { bufferPct } : {}),
    });
    return NextResponse.json(result);
  });
}
