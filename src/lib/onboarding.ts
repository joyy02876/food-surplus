import type { DatabaseSync } from "node:sqlite";
import { DEMO_TODAY, MEALS, addDays, fmtDate, type MealType } from "./dates";
import { loadRecipes, roundMoney } from "./costing";
import type { Hotel, Ingredient, Recipe, Supplier } from "./types";

export const SETUP_DATES = [0, 1, 2, 3].map((offset) => addDays(DEMO_TODAY, offset));

export const INGREDIENT_CATEGORIES = ["Proteins", "Dairy", "Produce", "Grains & Bakery", "Pantry", "Beverages", "Other"] as const;
export const INGREDIENT_UNITS = ["kg", "L", "pcs", "g", "ml"] as const;
export const RECIPE_COURSES = ["Starter", "Main", "Side", "Dessert", "Beverage"] as const;

export interface SetupProgress {
  completedAt: string | null;
  counts: { suppliers: number; ingredients: number; recipes: number; scheduledServices: number };
  ready: boolean;
  missing: string[];
}

export function isCustomHotel(hotel: Pick<Hotel, "scenario_key">): boolean {
  return hotel.scenario_key === "custom";
}

export function hotelSetupCompleted(db: DatabaseSync, hotelId: string): boolean {
  const row = db.prepare("SELECT completed_at FROM hotel_setup WHERE hotel_id = ?").get(hotelId) as { completed_at: string } | undefined;
  return Boolean(row?.completed_at);
}

function countRows(db: DatabaseSync, table: "suppliers" | "ingredients" | "recipes" | "services", hotelId: string, extra = ""): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE hotel_id = ? ${extra}`).get(hotelId) as { n: number };
  return row.n;
}

export function getSetupProgress(db: DatabaseSync, hotel: Hotel): SetupProgress {
  const row = db.prepare("SELECT completed_at FROM hotel_setup WHERE hotel_id = ?").get(hotel.id) as { completed_at: string } | undefined;
  const counts = {
    suppliers: countRows(db, "suppliers", hotel.id),
    ingredients: countRows(db, "ingredients", hotel.id),
    recipes: countRows(db, "recipes", hotel.id),
    scheduledServices: countRows(db, "services", hotel.id, "AND status = 'scheduled'"),
  };
  const missing: string[] = [];
  if (counts.suppliers < 1) missing.push("Add at least one supplier");
  if (counts.ingredients < 1) missing.push("Add at least one ingredient");
  if (counts.recipes < 1) missing.push("Add at least one recipe");
  if (counts.scheduledServices < 1) missing.push("Schedule at least one meal service for the coming days");
  return { completedAt: row?.completed_at ?? null, counts, ready: missing.length === 0, missing };
}

export interface SetupSupplier extends Supplier {
  ingredientCount: number;
}

export interface SetupIngredient extends Ingredient {
  supplierName: string;
}

export interface SetupRecipe extends Recipe {
  costPerPortion: number;
  itemCount: number;
  itemSummary: string;
}

export interface SetupScheduleCell {
  date: string;
  mealType: MealType;
  label: string;
  expectedGuests: number | null;
}

export interface SetupData {
  hotel: Hotel;
  suppliers: SetupSupplier[];
  ingredients: SetupIngredient[];
  recipes: SetupRecipe[];
  schedule: SetupScheduleCell[];
  progress: SetupProgress;
  categories: readonly string[];
  units: readonly string[];
  courses: readonly string[];
}

/** Loads everything the setup wizard renders for the signed-in hotel. */
export function loadSetupData(db: DatabaseSync, hotel: Hotel): SetupData {
  const suppliers = db
    .prepare("SELECT * FROM suppliers WHERE hotel_id = ? ORDER BY name COLLATE NOCASE")
    .all(hotel.id) as unknown as Supplier[];
  const ingredientRows = db
    .prepare("SELECT * FROM ingredients WHERE hotel_id = ? ORDER BY category, name COLLATE NOCASE")
    .all(hotel.id) as unknown as Ingredient[];
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  const ingredients: SetupIngredient[] = ingredientRows.map((row) => ({
    ...row,
    supplierName: supplierName.get(row.supplier_id) ?? "—",
  }));
  const usage = new Map<string, number>();
  for (const row of ingredients) usage.set(row.supplier_id, (usage.get(row.supplier_id) ?? 0) + 1);
  const recipesWithCost = [...loadRecipes(db, hotel.id).values()].sort(
    (a, b) => MEALS.indexOf(a.meal_type) - MEALS.indexOf(b.meal_type) || a.course.localeCompare(b.course) || a.name.localeCompare(b.name),
  );
  const recipes: SetupRecipe[] = recipesWithCost.map((recipe) => ({
    id: recipe.id,
    hotel_id: recipe.hotel_id,
    name: recipe.name,
    meal_type: recipe.meal_type,
    course: recipe.course,
    note: recipe.note,
    costPerPortion: roundMoney(recipe.costPerPortion),
    itemCount: recipe.items.length,
    itemSummary: recipe.items.map((item) => `${item.qty} ${item.unit} ${item.name}`).join(" · "),
  }));
  const serviceRows = db
    .prepare("SELECT date, meal_type, expected_guests FROM services WHERE hotel_id = ? AND date >= ? AND date <= ?")
    .all(hotel.id, SETUP_DATES[0], SETUP_DATES[SETUP_DATES.length - 1]) as unknown as Array<{
    date: string;
    meal_type: MealType;
    expected_guests: number;
  }>;
  const guestsByCell = new Map(serviceRows.map((row) => [`${row.date}|${row.meal_type}`, row.expected_guests]));
  const schedule: SetupScheduleCell[] = [];
  for (const date of SETUP_DATES) {
    for (const mealType of MEALS) {
      schedule.push({
        date,
        mealType,
        label: fmtDate(date),
        expectedGuests: guestsByCell.get(`${date}|${mealType}`) ?? null,
      });
    }
  }
  return {
    hotel,
    suppliers: suppliers.map((s) => ({ ...s, ingredientCount: usage.get(s.id) ?? 0 })),
    ingredients,
    recipes,
    schedule,
    progress: getSetupProgress(db, hotel),
    categories: INGREDIENT_CATEGORIES,
    units: INGREDIENT_UNITS,
    courses: RECIPE_COURSES,
  };
}
