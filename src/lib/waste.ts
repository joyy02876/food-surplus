import type { DatabaseSync } from "node:sqlite";
import { DEMO_TODAY, MEALS, addDays, fmtDate, isIsoDate, parseMeal, weekdayName, type MealType } from "./dates";
import { ceil5, clamp, loadRecipes, roundMoney, type RecipeWithCost } from "./costing";
import type { Hotel, ProductionRow } from "./types";

interface ProdRow {
  id: number;
  date: string;
  meal_type: MealType;
  recipe_id: string;
  guests: number;
  produced: number;
  consumed: number;
  discarded: number;
  source: string;
  note: string | null;
  created_at: string;
}

function loadProduction(db: DatabaseSync, hotelId: string, fromDate: string, toDate: string): ProdRow[] {
  return db
    .prepare(
      `SELECT id, date, meal_type, recipe_id, guests, produced, consumed, discarded, source, note, created_at
       FROM production
       WHERE hotel_id = ? AND date >= ? AND date <= ?
       ORDER BY date ASC`,
    )
    .all(hotelId, fromDate, toDate) as unknown as ProdRow[];
}

function latestClosedDate(db: DatabaseSync, hotelId: string): string {
  const row = db
    .prepare("SELECT MAX(date) AS d FROM production WHERE hotel_id = ? AND date <= ?")
    .get(hotelId, DEMO_TODAY) as { d: string | null } | undefined;
  return row?.d ?? DEMO_TODAY;
}

export interface WasteRecipeRow {
  recipeId: string;
  name: string;
  mealType: MealType;
  costPerPortion: number;
  produced: number;
  consumed: number;
  surplus: number;
  discarded: number;
  wastePct: number;
  surplusPct: number;
  discardCost: number;
  surplusCost: number;
  preventablePortions: number;
  preventableCost: number;
  services: number;
}

export interface WasteSummary {
  fromDate: string;
  toDate: string;
  days: number;
  totals: {
    produced: number;
    consumed: number;
    surplus: number;
    discarded: number;
    usableSurplus: number;
    surplusPct: number;
    wastePct: number;
    efficiencyPct: number;
    surplusCost: number;
    discardCost: number;
    usableSurplusCost: number;
  };
  comparison: {
    currentDiscardCost: number;
    previousDiscardCost: number;
    changePct: number;
    currentWastePct: number;
    previousWastePct: number;
    currentEfficiencyPct: number;
    previousEfficiencyPct: number;
  };
  topWasteRecipes: WasteRecipeRow[];
  categoryWaste: Array<{ category: string; cost: number; sharePct: number }>;
  patterns: Array<{ label: string; detail: string; wastePct: number; surplusPct: number; discardCost: number }>;
  preventable: { portions: number; cost: number };
  adjustments: Array<{ recipeId: string; name: string; mealType: MealType; fromAvg: number; toAvg: number; note: string }>;
}

export function analyzeWaste(db: DatabaseSync, hotel: Hotel, days = 7): WasteSummary {
  const end = latestClosedDate(db, hotel.id);
  const from = addDays(end, -(days - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  const recipes = loadRecipes(db, hotel.id);
  const rows = loadProduction(db, hotel.id, from, end);
  const prevRows = loadProduction(db, hotel.id, prevFrom, prevTo);

  const buffer = hotel.buffer_pct;
  const perRecipe = new Map<string, WasteRecipeRow>();
  const catCost = new Map<string, number>();
  const mealAgg = new Map<string, { produced: number; consumed: number; discarded: number }>();
  const dowAgg = new Map<number, { produced: number; consumed: number; discarded: number }>();
  let totalProduced = 0;
  let totalConsumed = 0;
  let totalDiscarded = 0;
  let totalSurplusCost = 0;
  let totalDiscardCost = 0;
  let preventablePortions = 0;
  let preventableCost = 0;

  for (const row of rows) {
    const recipe = recipes.get(row.recipe_id);
    if (!recipe) continue;
    const surplus = Math.max(0, row.produced - row.consumed);
    const recommended = ceil5(row.consumed * (1 + buffer));
    const excess = Math.max(0, row.produced - recommended);
    const preventable = Math.min(row.discarded, excess);
    const discardCost = row.discarded * recipe.costPerPortion;
    const surplusCost = surplus * recipe.costPerPortion;
    const prevCost = preventable * recipe.costPerPortion;

    totalProduced += row.produced;
    totalConsumed += row.consumed;
    totalDiscarded += row.discarded;
    totalSurplusCost += surplusCost;
    totalDiscardCost += discardCost;
    preventablePortions += preventable;
    preventableCost += prevCost;

    const agg = perRecipe.get(recipe.id) ?? {
      recipeId: recipe.id,
      name: recipe.name,
      mealType: recipe.meal_type,
      costPerPortion: recipe.costPerPortion,
      produced: 0,
      consumed: 0,
      surplus: 0,
      discarded: 0,
      wastePct: 0,
      surplusPct: 0,
      discardCost: 0,
      surplusCost: 0,
      preventablePortions: 0,
      preventableCost: 0,
      services: 0,
    };
    agg.produced += row.produced;
    agg.consumed += row.consumed;
    agg.surplus += surplus;
    agg.discarded += row.discarded;
    agg.discardCost += discardCost;
    agg.surplusCost += surplusCost;
    agg.preventablePortions += preventable;
    agg.preventableCost += prevCost;
    agg.services += 1;
    perRecipe.set(recipe.id, agg);

    for (const item of recipe.items) {
      catCost.set(item.category, (catCost.get(item.category) ?? 0) + row.discarded * item.qty * item.unitPrice);
    }

    const mealKey = row.meal_type;
    const m = mealAgg.get(mealKey) ?? { produced: 0, consumed: 0, discarded: 0 };
    m.produced += row.produced;
    m.consumed += row.consumed;
    m.discarded += row.discarded;
    mealAgg.set(mealKey, m);

    const dow = new Date(`${row.date}T12:00:00Z`).getUTCDay();
    const d = dowAgg.get(dow) ?? { produced: 0, consumed: 0, discarded: 0 };
    d.produced += row.produced;
    d.consumed += row.consumed;
    d.discarded += row.discarded;
    dowAgg.set(dow, d);
  }

  const topWasteRecipes = [...perRecipe.values()]
    .map((r) => ({
      ...r,
      wastePct: r.produced > 0 ? Math.round((r.discarded / r.produced) * 1000) / 10 : 0,
      surplusPct: r.produced > 0 ? Math.round((r.surplus / r.produced) * 1000) / 10 : 0,
      discardCost: roundMoney(r.discardCost),
      surplusCost: roundMoney(r.surplusCost),
      preventableCost: roundMoney(r.preventableCost),
    }))
    .sort((a, b) => b.discardCost - a.discardCost || b.surplus - a.surplus);

  const categoryTotal = [...catCost.values()].reduce((a, b) => a + b, 0) || 1;
  const categoryWaste = [...catCost.entries()]
    .map(([category, cost]) => ({ category, cost: roundMoney(cost), sharePct: Math.round((cost / categoryTotal) * 1000) / 10 }))
    .sort((a, b) => b.cost - a.cost);

  const patterns: WasteSummary["patterns"] = [];
  for (const meal of MEALS) {
    const m = mealAgg.get(meal);
    if (!m || m.produced === 0) continue;
    const wastePct = Math.round((m.discarded / m.produced) * 1000) / 10;
    const surplusPct = Math.round(((m.produced - m.consumed) / m.produced) * 1000) / 10;
    patterns.push({
      label: `${meal} service`,
      detail: `${m.produced} portions produced, ${m.discarded} discarded over ${days} day${days === 1 ? "" : "s"}`,
      wastePct,
      surplusPct,
      discardCost: roundMoney(m.discarded * (totalDiscardCost / Math.max(totalDiscarded, 1))),
    });
  }
  const mealPatterns = [...patterns].sort((a, b) => b.wastePct - a.wastePct);
  patterns.length = 0;
  patterns.push(...mealPatterns);
  let worstDow: { dow: number; pct: number; produced: number; discarded: number } | null = null;
  for (const [dow, agg] of dowAgg.entries()) {
    if (agg.produced < 50) continue;
    const pct = Math.round((agg.discarded / agg.produced) * 1000) / 10;
    if (!worstDow || pct > worstDow.pct) worstDow = { dow, pct, produced: agg.produced, discarded: agg.discarded };
  }
  if (worstDow) {
    patterns.push({
      label: `${weekdayName(addDays("2026-12-06", worstDow.dow))} pattern`,
      detail: `${worstDow.discarded} of ${worstDow.produced} portions discarded on this weekday`,
      wastePct: worstDow.pct,
      surplusPct: 0,
      discardCost: 0,
    });
  }
  const top = topWasteRecipes[0];
  if (top && top.services >= 2) {
    patterns.push({
      label: "Recurring per-dish pattern",
      detail: `${top.name} discarded ${top.wastePct}% of production across ${top.services} services`,
      wastePct: top.wastePct,
      surplusPct: top.surplusPct,
      discardCost: top.discardCost,
    });
  }

  let prevProduced = 0;
  let prevConsumed = 0;
  let prevDiscardCost = 0;
  for (const row of prevRows) {
    const recipe = recipes.get(row.recipe_id);
    prevProduced += row.produced;
    prevConsumed += row.consumed;
    if (recipe) prevDiscardCost += row.discarded * recipe.costPerPortion;
  }
  const currentWastePct = totalProduced > 0 ? (totalDiscarded / totalProduced) * 100 : 0;
  const previousWastePct = prevProduced > 0 ? (prevRows.reduce((s, r) => s + r.discarded, 0) / prevProduced) * 100 : 0;
  const currentEfficiencyPct = totalProduced > 0 ? (totalConsumed / totalProduced) * 100 : 0;
  const previousEfficiencyPct = prevProduced > 0 ? (prevConsumed / prevProduced) * 100 : 0;

  const adjustments = topWasteRecipes
    .filter((r) => r.preventablePortions > 0)
    .slice(0, 5)
    .map((r) => {
      const avgProduced = Math.round(r.produced / r.services);
      const avgConsumed = Math.round(r.consumed / r.services);
      return {
        recipeId: r.recipeId,
        name: r.name,
        mealType: r.mealType,
        fromAvg: avgProduced,
        toAvg: ceil5(avgConsumed * (1 + buffer)),
        note: `Trim about ${r.preventablePortions} portions over ${days} days (${r.preventableCost > 0 ? `AED ${Math.round(r.preventableCost)}` : "minimal cost"}) toward forecast demand + ${(buffer * 100).toFixed(0)}% buffer.`,
      };
    });

  const totalsProduced = totalProduced;
  return {
    fromDate: from,
    toDate: end,
    days,
    totals: {
      produced: totalsProduced,
      consumed: totalConsumed,
      surplus: Math.max(0, totalsProduced - totalConsumed),
      discarded: totalDiscarded,
      usableSurplus: Math.max(0, totalsProduced - totalConsumed - totalDiscarded),
      surplusPct: totalsProduced > 0 ? Math.round(((totalsProduced - totalConsumed) / totalsProduced) * 1000) / 10 : 0,
      wastePct: Math.round(currentWastePct * 10) / 10,
      efficiencyPct: Math.round(currentEfficiencyPct * 10) / 10,
      surplusCost: roundMoney(totalSurplusCost),
      discardCost: roundMoney(totalDiscardCost),
      usableSurplusCost: roundMoney(totalSurplusCost - totalDiscardCost),
    },
    comparison: {
      currentDiscardCost: roundMoney(totalDiscardCost),
      previousDiscardCost: roundMoney(prevDiscardCost),
      changePct: prevDiscardCost > 0 ? Math.round(((totalDiscardCost - prevDiscardCost) / prevDiscardCost) * 1000) / 10 : 0,
      currentWastePct: Math.round(currentWastePct * 10) / 10,
      previousWastePct: Math.round(previousWastePct * 10) / 10,
      currentEfficiencyPct: Math.round(currentEfficiencyPct * 10) / 10,
      previousEfficiencyPct: Math.round(previousEfficiencyPct * 10) / 10,
    },
    topWasteRecipes,
    categoryWaste,
    patterns,
    preventable: { portions: preventablePortions, cost: roundMoney(preventableCost) },
    adjustments,
  };
}

export interface WasteEntryResult {
  ok: true;
  entry: { id: number; date: string; mealType: MealType; recipeId: string; recipeName: string; produced: number; consumed: number; discarded: number; surplus: number; surplusPct: number; wastePct: number; surplusCost: number; discardCost: number };
  message: string;
}

export function recordWaste(
  db: DatabaseSync,
  hotel: Hotel,
  userId: string,
  input: { date?: unknown; mealType?: unknown; recipeId?: unknown; produced?: unknown; consumed?: unknown; discarded?: unknown; note?: unknown },
): WasteEntryResult | { ok: false; error: string } {
  const date = typeof input.date === "string" ? input.date : "";
  const mealType = parseMeal(input.mealType);
  const recipeId = typeof input.recipeId === "string" ? input.recipeId : "";
  const produced = Number(input.produced);
  const consumed = Number(input.consumed);
  const discarded = Number(input.discarded);
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 240) : "";
  if (!isIsoDate(date)) return { ok: false, error: "A valid service date (YYYY-MM-DD) is required." };
  if (!mealType) return { ok: false, error: "Meal type must be Breakfast, Lunch or Dinner." };
  if (![produced, consumed, discarded].every((n) => Number.isFinite(n) && n >= 0)) {
    return { ok: false, error: "Produced, consumed and discarded must be non-negative numbers." };
  }
  if (produced <= 0) return { ok: false, error: "Produced portions must be greater than zero." };
  if (consumed > produced) return { ok: false, error: "Consumed portions cannot exceed produced portions." };
  const surplus = produced - consumed;
  if (discarded > surplus) {
    return { ok: false, error: `Discarded portions cannot exceed the surplus (${surplus} portions). Leftover food that was not discarded stays recorded as usable surplus.` };
  }
  if (produced > 100000) return { ok: false, error: "Produced quantity looks unrealistically large." };

  const recipes = loadRecipes(db, hotel.id);
  const recipe = recipes.get(recipeId);
  if (!recipe) return { ok: false, error: "Recipe not found for this hotel." };
  if (recipe.meal_type !== mealType) return { ok: false, error: `${recipe.name} is not on the ${mealType} menu.` };

  const service = db
    .prepare("SELECT id, actual_guests, expected_guests FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .get(hotel.id, date, mealType) as { id: string; actual_guests: number | null; expected_guests: number } | undefined;
  if (!service) return { ok: false, error: `No service exists on ${fmtDate(date)} for ${mealType}.` };

  const guests = service.actual_guests ?? service.expected_guests;
  const existing = db
    .prepare("SELECT id FROM production WHERE hotel_id = ? AND service_id = ? AND recipe_id = ? AND source = 'manual'")
    .get(hotel.id, service.id, recipe.id) as { id: number } | undefined;
  const now = new Date().toISOString();
  let entryId: number;
  if (existing) {
    db.prepare("UPDATE production SET guests = ?, produced = ?, consumed = ?, discarded = ?, note = ?, created_at = ? WHERE id = ? AND hotel_id = ?").run(
      guests,
      produced,
      consumed,
      discarded,
      note || null,
      now,
      existing.id,
      hotel.id,
    );
    entryId = existing.id;
  } else {
    const result = db
      .prepare(
        "INSERT INTO production (hotel_id, service_id, date, meal_type, recipe_id, guests, produced, consumed, discarded, source, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)",
      )
      .run(hotel.id, service.id, date, mealType, recipe.id, guests, produced, consumed, discarded, note || null, now);
    entryId = Number(result.lastInsertRowid);
  }

  const surplusCost = roundMoney(surplus * recipe.costPerPortion);
  const discardCost = roundMoney(discarded * recipe.costPerPortion);
  const surplusPct = Math.round((surplus / produced) * 1000) / 10;
  const wastePct = Math.round((discarded / produced) * 1000) / 10;
  db.prepare("INSERT INTO activity (id, hotel_id, at, kind, text) VALUES (?, ?, ?, 'waste', ?)").run(
    `act-${crypto.randomUUID()}`,
    hotel.id,
    now,
    `Recorded ${recipe.name} on ${fmtDate(date)} ${mealType}: produced ${produced}, consumed ${consumed}, surplus ${surplus} (${clamp(surplusPct, 0, 100)}%), discarded ${discarded} → waste cost AED ${discardCost.toFixed(2)}.`,
  );
  return {
    ok: true,
    entry: {
      id: entryId,
      date,
      mealType,
      recipeId: recipe.id,
      recipeName: recipe.name,
      produced,
      consumed,
      discarded,
      surplus,
      surplusPct,
      wastePct,
      surplusCost,
      discardCost,
    },
    message: `${recipe.name}: surplus ${surplus} portions (${surplusPct}% of production), waste ${wastePct}% after recording ${discarded} discarded — surplus value AED ${surplusCost.toFixed(2)}, discarded cost AED ${discardCost.toFixed(2)}.`,
  };
}

export function recentWasteEntries(db: DatabaseSync, hotelId: string, limit = 12): Array<ProductionRow & { recipe_name: string }> {
  return db
    .prepare(
      `SELECT p.*, r.name AS recipe_name
       FROM production p JOIN recipes r ON r.id = p.recipe_id
       WHERE p.hotel_id = ? AND p.source = 'manual'
       ORDER BY p.created_at DESC LIMIT ?`,
    )
    .all(hotelId, limit) as unknown as Array<ProductionRow & { recipe_name: string }>;
}

export { loadProduction, loadRecipes };
