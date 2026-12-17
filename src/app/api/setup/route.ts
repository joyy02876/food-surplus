import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { parseMeal, isIsoDate, nowIso, type MealType } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { roundMoney } from "@/lib/costing";
import { recordActivity } from "@/lib/proposals";
import { SETUP_DATES, getSetupProgress, INGREDIENT_CATEGORIES, INGREDIENT_UNITS, RECIPE_COURSES } from "@/lib/onboarding";
import type { Hotel, Supplier } from "@/lib/types";
import { fail, numField, readJson, textField, withUser } from "@/lib/api";

function shortId(): string {
  return crypto.randomUUID().slice(0, 8);
}

function loadHotel(db: Awaited<ReturnType<typeof getDb>>, id: string): Hotel {
  return db
    .prepare("SELECT id, name, city, rooms, scenario_key, scenario_title, scenario_note, daily_budget, weekly_budget, buffer_pct FROM hotels WHERE id = ?")
    .get(id) as unknown as Hotel;
}

export async function POST(request: Request) {
  return withUser(async ({ user, hotel }) => {
    const body = await readJson(request);
    const action = textField(body.action, 40);
    const db = await getDb();

    if (action === "profile") {
      const name = textField(body.name, 80).replace(/\s+/g, " ");
      const city = textField(body.city, 60).replace(/\s+/g, " ");
      const label = textField(body.label, 60).replace(/\s+/g, " ");
      const note = textField(body.note, 240).replace(/\s+/g, " ");
      const rooms = numField(body.rooms);
      const dailyBudget = numField(body.dailyBudget);
      const weeklyBudget = numField(body.weeklyBudget);
      const bufferPct = numField(body.bufferPct);
      if (name.length < 2) return fail("Hotel name must be at least 2 characters.");
      if (city.length < 2) return fail("City must be at least 2 characters.");
      if (rooms === null || !Number.isInteger(rooms) || rooms < 1 || rooms > 5000) return fail("Rooms must be a whole number between 1 and 5,000.");
      if (dailyBudget === null || dailyBudget < 100 || dailyBudget > 10_000_000) return fail("Daily budget must be between AED 100 and AED 10,000,000.");
      if (weeklyBudget === null || weeklyBudget < 500 || weeklyBudget > 50_000_000) return fail("Weekly budget must be between AED 500 and AED 50,000,000.");
      if (bufferPct === null || bufferPct < 0 || bufferPct > 0.5) return fail("Safety buffer must be between 0% and 50%.");
      const roundedDaily = Math.round(dailyBudget * 100) / 100;
      const roundedWeekly = Math.round(weeklyBudget * 100) / 100;
      const roundedBuffer = Math.round(bufferPct * 1000) / 1000;
      db.prepare(
        "UPDATE hotels SET name = ?, city = ?, rooms = ?, scenario_title = ?, scenario_note = ?, daily_budget = ?, weekly_budget = ?, buffer_pct = ? WHERE id = ?",
      ).run(
        name,
        city,
        rooms,
        label || "Custom workspace",
        note || "Custom workspace created by its manager. Figures are computed from the details entered in Hotel setup.",
        roundedDaily,
        roundedWeekly,
        roundedBuffer,
        hotel.id,
      );
      recordActivity(
        db,
        hotel.id,
        "settings",
        `${user.name} updated the hotel profile — ${name}, ${city}, ${rooms} rooms, daily budget AED ${roundedDaily.toFixed(2)}, weekly budget AED ${roundedWeekly.toFixed(2)}, safety buffer ${(roundedBuffer * 100).toFixed(1)}%.`,
      );
      return NextResponse.json({ ok: true, hotel: loadHotel(db, hotel.id), message: "Hotel profile saved." });
    }

    if (action === "add_supplier") {
      const name = textField(body.name, 80).replace(/\s+/g, " ");
      const city = textField(body.city, 60).replace(/\s+/g, " ") || hotel.city;
      const leadDays = numField(body.leadDays ?? 2);
      if (name.length < 2) return fail("Supplier name must be at least 2 characters.");
      if (city.length < 2) return fail("Supplier city must be at least 2 characters.");
      if (leadDays === null || !Number.isInteger(leadDays) || leadDays < 0 || leadDays > 14) return fail("Lead time must be a whole number of days between 0 and 14.");
      const count = (db.prepare("SELECT COUNT(*) AS n FROM suppliers WHERE hotel_id = ?").get(hotel.id) as { n: number }).n;
      if (count >= 40) return fail("This workspace already has 40 suppliers — the maximum for the demo.");
      const duplicate = db.prepare("SELECT id FROM suppliers WHERE hotel_id = ? AND lower(name) = lower(?)").get(hotel.id, name);
      if (duplicate) return fail("A supplier with this name already exists.");
      const id = `${hotel.id}:sup:${shortId()}`;
      db.prepare("INSERT INTO suppliers (id, hotel_id, name, city, lead_days) VALUES (?, ?, ?, ?, ?)").run(id, hotel.id, name, city, leadDays);
      recordActivity(db, hotel.id, "settings", `${user.name} added supplier ${name} (${leadDays}-day lead time).`);
      const supplier = db.prepare("SELECT * FROM suppliers WHERE id = ?").get(id) as unknown as Supplier;
      return NextResponse.json({ ok: true, supplier, message: `${name} added.` });
    }

    if (action === "delete_supplier") {
      const id = textField(body.id, 160);
      const supplier = db.prepare("SELECT * FROM suppliers WHERE id = ? AND hotel_id = ?").get(id, hotel.id) as unknown as Supplier | undefined;
      if (!supplier) return fail("Supplier not found.");
      const used = (db.prepare("SELECT COUNT(*) AS n FROM ingredients WHERE hotel_id = ? AND supplier_id = ?").get(hotel.id, id) as { n: number }).n;
      if (used > 0) return fail(`${supplier.name} is the supplier for ${used} ingredient${used === 1 ? "" : "s"}. Reassign or remove those ingredients first.`);
      db.prepare("DELETE FROM suppliers WHERE id = ? AND hotel_id = ?").run(id, hotel.id);
      recordActivity(db, hotel.id, "settings", `${user.name} removed supplier ${supplier.name}.`);
      return NextResponse.json({ ok: true, message: `${supplier.name} removed.` });
    }

    if (action === "add_ingredient") {
      const name = textField(body.name, 80).replace(/\s+/g, " ");
      const category = textField(body.category, 40);
      const unit = textField(body.unit, 10);
      const supplierId = textField(body.supplierId, 160);
      const expiresOn = textField(body.expiresOn, 10);
      const stockQty = numField(body.stockQty ?? 0);
      const minStock = numField(body.minStock ?? 0);
      const unitPrice = numField(body.unitPrice);
      if (name.length < 2) return fail("Ingredient name must be at least 2 characters.");
      if (!INGREDIENT_CATEGORIES.includes(category as (typeof INGREDIENT_CATEGORIES)[number])) return fail("Choose an ingredient category from the list.");
      if (!INGREDIENT_UNITS.includes(unit as (typeof INGREDIENT_UNITS)[number])) return fail("Choose a unit from the list (kg, L, pcs, g, ml).");
      if (stockQty === null || stockQty < 0 || stockQty > 1_000_000) return fail("Stock on hand must be between 0 and 1,000,000.");
      if (minStock === null || minStock < 0 || minStock > 1_000_000) return fail("Reorder point must be between 0 and 1,000,000.");
      if (unitPrice === null || unitPrice < 0.01 || unitPrice > 100_000) return fail("Unit price must be between AED 0.01 and AED 100,000 per unit.");
      if (!isIsoDate(expiresOn)) return fail("Enter an expiry date (YYYY-MM-DD).");
      const supplier = db.prepare("SELECT id FROM suppliers WHERE id = ? AND hotel_id = ?").get(supplierId, hotel.id);
      if (!supplier) return fail("Choose a supplier for this ingredient.");
      const count = (db.prepare("SELECT COUNT(*) AS n FROM ingredients WHERE hotel_id = ?").get(hotel.id) as { n: number }).n;
      if (count >= 200) return fail("This workspace already has 200 ingredients — the maximum for the demo.");
      const duplicate = db.prepare("SELECT id FROM ingredients WHERE hotel_id = ? AND lower(name) = lower(?)").get(hotel.id, name);
      if (duplicate) return fail("An ingredient with this name already exists.");
      const id = `${hotel.id}:ing:${shortId()}`;
      db.prepare(
        "INSERT INTO ingredients (id, hotel_id, name, category, unit, stock_qty, unit_price, supplier_id, expires_on, min_stock) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).run(
        id,
        hotel.id,
        name,
        category,
        unit,
        Math.round(stockQty * 1000) / 1000,
        roundMoney(unitPrice),
        supplierId,
        expiresOn,
        Math.round(minStock * 1000) / 1000,
      );
      recordActivity(db, hotel.id, "settings", `${user.name} added ingredient ${name} (${stockQty} ${unit} in stock at AED ${unitPrice.toFixed(2)} / ${unit}).`);
      return NextResponse.json({ ok: true, id, message: `${name} added to the ingredient register.` });
    }

    if (action === "delete_ingredient") {
      const id = textField(body.id, 160);
      const ingredient = db.prepare("SELECT * FROM ingredients WHERE id = ? AND hotel_id = ?").get(id, hotel.id) as unknown as { id: string; name: string } | undefined;
      if (!ingredient) return fail("Ingredient not found.");
      const usedBy = db
        .prepare("SELECT r.name FROM recipe_items ri JOIN recipes r ON r.id = ri.recipe_id WHERE ri.ingredient_id = ? AND r.hotel_id = ?")
        .all(id, hotel.id) as unknown as Array<{ name: string }>;
      if (usedBy.length > 0) {
        return fail(`${ingredient.name} is used in ${usedBy.length} recipe${usedBy.length === 1 ? "" : "s"} (${usedBy.slice(0, 3).map((r) => r.name).join(", ")}${usedBy.length > 3 ? ", …" : ""}). Remove it from those recipes first.`);
      }
      db.prepare("DELETE FROM ingredients WHERE id = ? AND hotel_id = ?").run(id, hotel.id);
      recordActivity(db, hotel.id, "settings", `${user.name} removed ingredient ${ingredient.name}.`);
      return NextResponse.json({ ok: true, message: `${ingredient.name} removed.` });
    }

    if (action === "add_recipe") {
      const name = textField(body.name, 80).replace(/\s+/g, " ");
      const mealType = parseMeal(body.mealType);
      const course = textField(body.course, 30);
      const note = textField(body.note, 240).replace(/\s+/g, " ");
      if (name.length < 2) return fail("Recipe name must be at least 2 characters.");
      if (!mealType) return fail("Choose a meal for this recipe: Breakfast, Lunch or Dinner.");
      if (!RECIPE_COURSES.includes(course as (typeof RECIPE_COURSES)[number])) return fail("Choose a course: Starter, Main, Side, Dessert or Beverage.");
      if (!Array.isArray(body.items) || body.items.length === 0) return fail("Add at least one ingredient to the recipe.");
      if (body.items.length > 30) return fail("A recipe can use at most 30 ingredient lines.");
      const ingredientRows = db.prepare("SELECT id, name FROM ingredients WHERE hotel_id = ?").all(hotel.id) as unknown as Array<{ id: string; name: string }>;
      const ingredientIds = new Set(ingredientRows.map((row) => row.id));
      const items: Array<{ ingredientId: string; qty: number }> = [];
      const seen = new Set<string>();
      for (const raw of body.items as unknown[]) {
        if (!raw || typeof raw !== "object") return fail("Each recipe line needs an ingredient and a quantity.");
        const row = raw as Record<string, unknown>;
        const ingredientId = textField(row.ingredientId, 160);
        const qty = numField(row.qty);
        if (!ingredientId || !ingredientIds.has(ingredientId)) return fail("Each recipe line must use an ingredient from this workspace.");
        if (qty === null || qty <= 0 || qty > 10000) return fail("Ingredient quantities must be greater than 0 and at most 10,000.");
        if (seen.has(ingredientId)) return fail("Each ingredient can appear only once per recipe — combine the quantities.");
        seen.add(ingredientId);
        items.push({ ingredientId, qty: Math.round(qty * 1000) / 1000 });
      }
      const count = (db.prepare("SELECT COUNT(*) AS n FROM recipes WHERE hotel_id = ?").get(hotel.id) as { n: number }).n;
      if (count >= 100) return fail("This workspace already has 100 recipes — the maximum for the demo.");
      const duplicate = db.prepare("SELECT id FROM recipes WHERE hotel_id = ? AND lower(name) = lower(?)").get(hotel.id, name);
      if (duplicate) return fail("A recipe with this name already exists.");
      const id = `${hotel.id}:rec:${shortId()}`;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("INSERT INTO recipes (id, hotel_id, name, meal_type, course, note) VALUES (?, ?, ?, ?, ?, ?)").run(
          id,
          hotel.id,
          name,
          mealType,
          course,
          note || `House recipe — ${course.toLowerCase()} served at ${mealType.toLowerCase()}.`,
        );
        const insItem = db.prepare("INSERT INTO recipe_items (recipe_id, ingredient_id, qty) VALUES (?, ?, ?)");
        for (const item of items) insItem.run(id, item.ingredientId, item.qty);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      recordActivity(db, hotel.id, "settings", `${user.name} added recipe ${name} (${mealType} · ${course}, ${items.length} ingredient${items.length === 1 ? "" : "s"}).`);
      return NextResponse.json({ ok: true, id, message: `${name} added to the ${mealType} menu.` });
    }

    if (action === "delete_recipe") {
      const id = textField(body.id, 160);
      const recipe = db.prepare("SELECT * FROM recipes WHERE id = ? AND hotel_id = ?").get(id, hotel.id) as unknown as { id: string; name: string } | undefined;
      if (!recipe) return fail("Recipe not found.");
      const history = (db.prepare("SELECT COUNT(*) AS n FROM production WHERE hotel_id = ? AND recipe_id = ?").get(hotel.id, id) as { n: number }).n;
      if (history > 0) return fail(`${recipe.name} has ${history} recorded service line${history === 1 ? "" : "s"}. Recipes with service history cannot be deleted.`);
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("DELETE FROM plan_entries WHERE hotel_id = ? AND recipe_id = ?").run(hotel.id, id);
        db.prepare("DELETE FROM recipe_items WHERE recipe_id = ?").run(id);
        db.prepare("DELETE FROM recipes WHERE id = ? AND hotel_id = ?").run(id, hotel.id);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      recordActivity(db, hotel.id, "settings", `${user.name} removed recipe ${recipe.name}.`);
      return NextResponse.json({ ok: true, message: `${recipe.name} removed.` });
    }

    if (action === "schedule") {
      if (!Array.isArray(body.entries) || body.entries.length === 0) return fail("No service days were supplied.");
      if (body.entries.length > SETUP_DATES.length * 3) return fail("Too many schedule entries.");
      const cells: Array<{ date: string; mealType: MealType; expectedGuests: number }> = [];
      for (const raw of body.entries as unknown[]) {
        if (!raw || typeof raw !== "object") return fail("Each schedule entry needs a date, meal and guest count.");
        const row = raw as Record<string, unknown>;
        const date = textField(row.date, 10);
        const mealType = parseMeal(row.mealType);
        const expectedGuests = numField(row.expectedGuests);
        if (!isIsoDate(date) || !SETUP_DATES.includes(date)) return fail(`Dates must fall between ${SETUP_DATES[0]} and ${SETUP_DATES[SETUP_DATES.length - 1]}.`);
        if (!mealType) return fail("Meal type must be Breakfast, Lunch or Dinner.");
        if (expectedGuests === null || !Number.isInteger(expectedGuests) || expectedGuests < 0 || expectedGuests > 20000) {
          return fail("Expected guests must be a whole number between 0 and 20,000.");
        }
        cells.push({ date, mealType, expectedGuests });
      }
      const upsert = db.prepare(
        `INSERT INTO services (id, hotel_id, date, meal_type, expected_guests, actual_guests, status)
         VALUES (?, ?, ?, ?, ?, NULL, 'scheduled')
         ON CONFLICT(id) DO UPDATE SET expected_guests = excluded.expected_guests
         WHERE services.hotel_id = excluded.hotel_id AND services.status = 'scheduled'`,
      );
      const existingScheduled = db.prepare("SELECT id, status FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?");
      const deleteScheduled = db.prepare("DELETE FROM services WHERE id = ? AND hotel_id = ? AND status = 'scheduled'");
      const planCount = db.prepare("SELECT COUNT(*) AS n FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ?");
      for (const cell of cells) {
        const existing = existingScheduled.get(hotel.id, cell.date, cell.mealType) as { id: string; status: string } | undefined;
        if (existing && existing.status !== "scheduled") {
          return fail(`${cell.mealType} on ${cell.date} is already closed service history and cannot be re-scheduled.`);
        }
        if (cell.expectedGuests === 0 && existing) {
          const planned = (planCount.get(hotel.id, cell.date, cell.mealType) as { n: number }).n;
          if (planned > 0) return fail(`${cell.mealType} on ${cell.date} has ${planned} saved plan line${planned === 1 ? "" : "s"} — clear the plan before removing the service.`);
        }
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const cell of cells) {
          const existing = existingScheduled.get(hotel.id, cell.date, cell.mealType) as { id: string; status: string } | undefined;
          if (cell.expectedGuests === 0) {
            if (existing) deleteScheduled.run(existing.id, hotel.id);
            continue;
          }
          upsert.run(existing?.id ?? `${hotel.id}:svc:${cell.date}:${cell.mealType}`, hotel.id, cell.date, cell.mealType, cell.expectedGuests);
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      recordActivity(db, hotel.id, "plan", `${user.name} saved the expected-guests schedule for ${SETUP_DATES[0]} to ${SETUP_DATES[SETUP_DATES.length - 1]}.`);
      return NextResponse.json({ ok: true, message: "Service schedule saved." });
    }

    if (action === "complete") {
      const progress = getSetupProgress(db, hotel);
      if (!progress.ready) return fail(`The workspace is not ready yet — ${progress.missing.join("; ")}.`);
      db.prepare("INSERT OR REPLACE INTO hotel_setup (hotel_id, completed_at) VALUES (?, ?)").run(hotel.id, nowIso());
      recordActivity(db, hotel.id, "settings", `${user.name} completed the hotel setup (${progress.counts.suppliers} suppliers, ${progress.counts.ingredients} ingredients, ${progress.counts.recipes} recipes, ${progress.counts.scheduledServices} scheduled services).`);
      return NextResponse.json({ ok: true, redirect: "/app", message: "Hotel setup complete." });
    }

    return fail("Unknown setup action.");
  });
}
