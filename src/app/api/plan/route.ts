import { NextResponse } from "next/server";
import { DEMO_TODAY, fmtDate, isIsoDate, nowIso, parseMeal } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { loadRecipes, roundMoney } from "@/lib/costing";
import { fail, numField, readJson, withUser } from "@/lib/api";

interface EntryInput {
  recipeId: string;
  portions: number;
}

export async function POST(request: Request) {
  return withUser(async ({ user, hotel }) => {
    const body = await readJson(request);
    const date = typeof body.date === "string" ? body.date : "";
    const mealType = parseMeal(body.mealType);
    if (!isIsoDate(date)) return fail("A valid date (YYYY-MM-DD) is required.");
    if (!mealType) return fail("Meal type must be Breakfast, Lunch or Dinner.");
    const db = await getDb();
    const service = db
      .prepare("SELECT id, expected_guests FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?")
      .get(hotel.id, date, mealType) as { id: string; expected_guests: number } | undefined;
    if (!service) return fail(`No ${mealType} service is scheduled on ${fmtDate(date)}. Plans can only be saved for scheduled services.`);

    const guestsInput = body.guests === undefined || body.guests === null ? service.expected_guests : numField(body.guests);
    if (guestsInput === null || !Number.isInteger(guestsInput) || guestsInput < 1 || guestsInput > 20000) {
      return fail("Guest count must be a whole number between 1 and 20,000.");
    }
    const guests = guestsInput;

    if (!Array.isArray(body.entries)) return fail("Plan entries are required.");
    const recipes = loadRecipes(db, hotel.id);
    const entries: EntryInput[] = [];
    const seen = new Set<string>();
    for (const raw of body.entries as unknown[]) {
      if (!raw || typeof raw !== "object") return fail("Each plan entry must include a recipe and portions.");
      const row = raw as Record<string, unknown>;
      const recipeId = typeof row.recipeId === "string" ? row.recipeId : "";
      const portions = numField(row.portions);
      if (!recipeId) return fail("Each plan entry must reference a recipe.");
      if (portions === null || portions < 0 || portions > 100000) return fail("Portions must be numbers between 0 and 100,000.");
      const recipe = recipes.get(recipeId);
      if (!recipe) return fail("A selected recipe does not belong to this hotel.");
      if (recipe.meal_type !== mealType) return fail(`${recipe.name} is not on the ${mealType} menu.`);
      if (seen.has(recipeId)) return fail(`Duplicate entry for ${recipe.name}.`);
      seen.add(recipeId);
      entries.push({ recipeId, portions: Math.round(portions) });
    }
    if (entries.length === 0) return fail("The plan needs at least one dish.");
    if (entries.every((e) => e.portions === 0)) return fail("At least one dish must have portions greater than zero.");

    const now = nowIso();
    const updateService = db.prepare("UPDATE services SET expected_guests = ? WHERE id = ? AND hotel_id = ?");
    const updateEntry = db.prepare(
      "UPDATE plan_entries SET portions = ?, guests = ?, updated_at = ?, updated_by = ? WHERE hotel_id = ? AND date = ? AND meal_type = ? AND recipe_id = ?",
    );
    const insertEntry = db.prepare(
      "INSERT INTO plan_entries (id, hotel_id, date, meal_type, recipe_id, guests, portions, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const deleteEntry = db.prepare("DELETE FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ? AND recipe_id = ?");

    db.exec("BEGIN IMMEDIATE");
    try {
      updateService.run(guests, service.id, hotel.id);
      for (const entry of entries) {
        if (entry.portions <= 0) {
          deleteEntry.run(hotel.id, date, mealType, entry.recipeId);
          continue;
        }
        const info = updateEntry.run(entry.portions, guests, now, user.name, hotel.id, date, mealType, entry.recipeId);
        if (Number(info.changes) === 0) {
          insertEntry.run(`plan-${hotel.id}-${date}-${mealType}-${entry.recipeId}`, hotel.id, date, mealType, entry.recipeId, guests, entry.portions, now, user.name);
        }
      }
      db.prepare("INSERT INTO activity (id, hotel_id, at, kind, text) VALUES (?, ?, ?, 'plan', ?)").run(
        `act-${crypto.randomUUID()}`,
        hotel.id,
        now,
        `${user.name} saved the ${mealType} plan for ${fmtDate(date)} (${guests} guests).`,
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    let totalPortions = 0;
    let totalCost = 0;
    for (const entry of entries) {
      totalPortions += entry.portions;
      totalCost += entry.portions * (recipes.get(entry.recipeId)?.costPerPortion ?? 0);
    }
    return NextResponse.json({
      ok: true,
      date,
      mealType,
      guests,
      totalPortions,
      totalCost: roundMoney(totalCost),
      message: `Saved the ${mealType} plan for ${fmtDate(date)} — ${totalPortions} portions, estimated cost AED ${roundMoney(totalCost).toFixed(2)} for ${guests} guests.`,
    });
  });
}

export async function GET() {
  return withUser(async ({ hotel }) => {
    const db = await getDb();
    const rows = db
      .prepare(
        `SELECT pe.date, pe.meal_type, pe.recipe_id, pe.portions, pe.guests, pe.updated_at, pe.updated_by
         FROM plan_entries pe WHERE pe.hotel_id = ? AND pe.date >= ? ORDER BY pe.date ASC, pe.meal_type ASC, pe.recipe_id ASC`,
      )
      .all(hotel.id, DEMO_TODAY);
    return NextResponse.json({ today: DEMO_TODAY, entries: rows });
  }, { readOnly: true });
}
