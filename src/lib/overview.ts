import type { DatabaseSync } from "node:sqlite";
import { DEMO_TODAY, MEALS, addDays, fmtDate, weekStartMonday, type MealType } from "./dates";
import { loadRecipes, roundMoney } from "./costing";
import { forecastService, plannedCostPerPortion } from "./forecast";
import { analyzeInventory } from "./inventory";
import { generateRecommendations, type Recommendation } from "./recommendations";
import type { Hotel } from "./types";

interface ProdLite {
  date: string;
  meal_type: MealType;
  recipe_id: string;
  produced: number;
  consumed: number;
  discarded: number;
}

export interface MealOverview {
  mealType: MealType;
  expectedGuests: number;
  plannedPortions: number;
  plannedCost: number;
  forecastConsumption: number;
  recommendedProduction: number;
  recommendedCost: number;
  expectedSurplus: number;
  confidence: number;
  wastePct7d: number;
  efficiency7dPct: number;
}

export interface OverviewData {
  today: string;
  totals: {
    expectedGuests: number;
    plannedPortions: number;
    plannedCost: number;
    plannedCostToday: number;
    budget: number;
    budgetVariancePct: number;
    forecastProduction: number;
    forecastConsumption: number;
    expectedSurplus: number;
    expectedSurplusPct: number;
    expectedWasteCost: number;
    forecastCost: number;
    efficiencyTodayPct: number;
    efficiency7dPct: number;
    wastePct7d: number;
    produced7d: number;
    consumed7d: number;
    discarded7d: number;
    wasteCost7d: number;
    surplusCost7d: number;
  };
  meals: MealOverview[];
  weekly: Array<{ date: string; label: string; produced: number; consumed: number; discarded: number }>;
  wasteTrend: Array<{ date: string; label: string; wastePct: number; surplusPct: number; discardCost: number }>;
  budgetChart: Array<{ label: string; budget: number; expenditure: number; planned: boolean }>;
  mealPerformance: Array<{ mealType: MealType; produced: number; consumed: number; surplus: number; wastePct: number; efficiencyPct: number; wasteCost: number; topRecipe: string }>;
  alerts: Array<{ id: string; name: string; type: "expired" | "shortage" | "low" | "expiring"; detail: string }>;
  recommendations: Recommendation[];
  openProposals: number;
  historyDays: number;
}

export function getOverview(db: DatabaseSync, hotel: Hotel): OverviewData {
  const recipes = loadRecipes(db, hotel.id);
  const costOf = (rid: string) => recipes.get(rid)?.costPerPortion ?? 0;

  const todayServices = db
    .prepare("SELECT meal_type, expected_guests FROM services WHERE hotel_id = ? AND date = ?")
    .all(hotel.id, DEMO_TODAY) as unknown as Array<{ meal_type: MealType; expected_guests: number }>;
  const todayGuests = new Map(todayServices.map((s) => [s.meal_type, s.expected_guests]));

  const planToday = db
    .prepare("SELECT meal_type, recipe_id, portions FROM plan_entries WHERE hotel_id = ? AND date = ?")
    .all(hotel.id, DEMO_TODAY) as unknown as Array<{ meal_type: MealType; recipe_id: string; portions: number }>;

  const from14 = addDays(DEMO_TODAY, -14);
  const from7 = addDays(DEMO_TODAY, -6);
  const end7 = addDays(DEMO_TODAY, -1);
  const rows14 = db
    .prepare(
      `SELECT date, meal_type, recipe_id, produced, consumed, discarded
       FROM production
       WHERE hotel_id = ? AND date >= ? AND date <= ?
       ORDER BY date ASC`,
    )
    .all(hotel.id, from14, end7) as unknown as ProdLite[];
  const rows7 = rows14.filter((row) => row.date >= from7);

  // Per-meal historical discard share (last 14 days) — used to convert expected surplus to waste cost.
  const discardShare = new Map<MealType, number>();
  for (const meal of MEALS) {
    const list = rows14.filter((row) => row.meal_type === meal);
    const produced = list.reduce((s, r) => s + r.produced, 0);
    const discarded = list.reduce((s, r) => s + r.discarded, 0);
    discardShare.set(meal, produced > 0 ? Math.min(0.95, Math.max(0.4, discarded / produced)) : 0.75);
  }

  const meals: MealOverview[] = MEALS.map((meal) => {
    const expectedGuests = todayGuests.get(meal) ?? 0;
    const forecast = forecastService(db, hotel, DEMO_TODAY, meal, {
      expectedGuests: expectedGuests > 0 ? expectedGuests : undefined,
    });
    const planRows = planToday.filter((row) => row.meal_type === meal);
    const plannedPortions = planRows.reduce((s, r) => s + r.portions, 0);
    const plannedCost = roundMoney(planRows.reduce((s, r) => s + r.portions * costOf(r.recipe_id), 0));
    const mealRows7 = rows7.filter((row) => row.meal_type === meal);
    const produced = mealRows7.reduce((s, r) => s + r.produced, 0);
    const consumed = mealRows7.reduce((s, r) => s + r.consumed, 0);
    const discarded = mealRows7.reduce((s, r) => s + r.discarded, 0);
    return {
      mealType: meal,
      expectedGuests,
      plannedPortions,
      plannedCost,
      forecastConsumption: forecast.forecastConsumption,
      recommendedProduction: forecast.recommendedProduction,
      recommendedCost: forecast.recommendedCost,
      expectedSurplus: forecast.expectedSurplus,
      confidence: forecast.confidence,
      wastePct7d: produced > 0 ? Math.round((discarded / produced) * 1000) / 10 : 0,
      efficiency7dPct: produced > 0 ? Math.round((consumed / produced) * 1000) / 10 : 0,
    };
  });

  const expectedGuests = meals.reduce((s, m) => s + m.expectedGuests, 0);
  const plannedPortions = meals.reduce((s, m) => s + m.plannedPortions, 0);
  const plannedCostToday = roundMoney(meals.reduce((s, m) => s + m.plannedCost, 0));
  const forecastProduction = meals.reduce((s, m) => s + m.recommendedProduction, 0);
  const forecastConsumption = meals.reduce((s, m) => s + m.forecastConsumption, 0);
  const expectedSurplus = Math.max(0, forecastProduction - forecastConsumption);
  const forecastCost = roundMoney(meals.reduce((s, m) => s + m.recommendedCost, 0));

  let expectedWasteCost = 0;
  for (const meal of meals) {
    let cpp = plannedCostPerPortion(db, hotel.id, DEMO_TODAY, meal.mealType);
    if (cpp <= 0 && meal.recommendedProduction > 0) cpp = meal.recommendedCost / meal.recommendedProduction;
    expectedWasteCost += meal.expectedSurplus * cpp * (discardShare.get(meal.mealType) ?? 0.75);
  }
  expectedWasteCost = roundMoney(expectedWasteCost);

  const totalProduced7 = rows7.reduce((s, r) => s + r.produced, 0);
  const totalConsumed7 = rows7.reduce((s, r) => s + r.consumed, 0);
  const totalDiscarded7 = rows7.reduce((s, r) => s + r.discarded, 0);
  const wasteCost7 = rows7.reduce((s, r) => s + r.discarded * costOf(r.recipe_id), 0);
  const surplusCost7 = rows7.reduce((s, r) => s + Math.max(0, r.produced - r.consumed) * costOf(r.recipe_id), 0);

  // Daily charts — last 7 closed days.
  const weekly: OverviewData["weekly"] = [];
  const budgetChart: OverviewData["budgetChart"] = [];
  for (let i = 7; i >= 1; i -= 1) {
    const date = addDays(DEMO_TODAY, -i);
    const dayRows = rows7.filter((row) => row.date === date);
    const produced = dayRows.reduce((s, r) => s + r.produced, 0);
    const consumed = dayRows.reduce((s, r) => s + r.consumed, 0);
    const discarded = dayRows.reduce((s, r) => s + r.discarded, 0);
    weekly.push({ date, label: fmtDate(date), produced, consumed, discarded });
    budgetChart.push({
      label: fmtDate(date),
      budget: hotel.daily_budget,
      expenditure: roundMoney(dayRows.reduce((s, r) => s + r.produced * costOf(r.recipe_id), 0)),
      planned: false,
    });
  }
  budgetChart.push({ label: "Today (plan)", budget: hotel.daily_budget, expenditure: plannedCostToday, planned: true });

  const wasteTrend: OverviewData["wasteTrend"] = [];
  for (let i = 13; i >= 0; i -= 1) {
    const date = addDays(DEMO_TODAY, -1 - i);
    const dayRows = rows14.filter((row) => row.date === date);
    const produced = dayRows.reduce((s, r) => s + r.produced, 0);
    const consumed = dayRows.reduce((s, r) => s + r.consumed, 0);
    const discarded = dayRows.reduce((s, r) => s + r.discarded, 0);
    wasteTrend.push({
      date,
      label: fmtDate(date),
      wastePct: produced > 0 ? Math.round((discarded / produced) * 1000) / 10 : 0,
      surplusPct: produced > 0 ? Math.round(((produced - consumed) / produced) * 1000) / 10 : 0,
      discardCost: roundMoney(dayRows.reduce((s, r) => s + r.discarded * costOf(r.recipe_id), 0)),
    });
  }

  const mealPerformance: OverviewData["mealPerformance"] = MEALS.map((meal) => {
    const list = rows7.filter((row) => row.meal_type === meal);
    const produced = list.reduce((s, r) => s + r.produced, 0);
    const consumed = list.reduce((s, r) => s + r.consumed, 0);
    const discarded = list.reduce((s, r) => s + r.discarded, 0);
    const byRecipe = new Map<string, number>();
    for (const row of list) {
      byRecipe.set(row.recipe_id, (byRecipe.get(row.recipe_id) ?? 0) + Math.max(0, row.produced - row.consumed) * costOf(row.recipe_id));
    }
    const top = [...byRecipe.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      mealType: meal,
      produced,
      consumed,
      surplus: Math.max(0, produced - consumed),
      wastePct: produced > 0 ? Math.round((discarded / produced) * 1000) / 10 : 0,
      efficiencyPct: produced > 0 ? Math.round((consumed / produced) * 1000) / 10 : 0,
      wasteCost: roundMoney(list.reduce((s, r) => s + r.discarded * costOf(r.recipe_id), 0)),
      topRecipe: top ? `${recipes.get(top[0])?.name ?? top[0]} (AED ${top[1].toFixed(0)} surplus value)` : "—",
    };
  });

  const inventory = analyzeInventory(db, hotel);
  const rank = { expired: 0, shortage: 1, low: 2, expiring: 3 } as const;
  const alerts = inventory.ingredients
    .filter((item) => item.status !== "ok")
    .sort((a, b) => rank[a.status as keyof typeof rank] - rank[b.status as keyof typeof rank])
    .slice(0, 6)
    .map((item) => ({
      id: item.id,
      name: item.name,
      type: item.status as "expired" | "shortage" | "low" | "expiring",
      detail:
        item.status === "expired"
          ? `Expired ${Math.abs(item.daysToExpiry)}d ago — ${item.stockQty} ${item.unit} unusable`
          : item.status === "shortage"
            ? `Short ${item.shortageQty} ${item.unit} for the planned menu`
            : item.status === "expiring"
              ? `${item.stockQty} ${item.unit} expires in ${item.daysToExpiry}d`
              : `Below minimum stock (${item.minStock} ${item.unit})`,
    }));

  const recommendations = generateRecommendations(db, hotel).slice(0, 4);
  const openProposals = Number(
    (db.prepare("SELECT COUNT(*) AS n FROM proposals WHERE hotel_id = ? AND status = 'pending'").get(hotel.id) as { n: number }).n,
  );
  const historyDays = Number(
    (db.prepare("SELECT COUNT(DISTINCT date) AS n FROM services WHERE hotel_id = ? AND status = 'closed'").get(hotel.id) as { n: number }).n,
  );

  return {
    today: DEMO_TODAY,
    totals: {
      expectedGuests,
      plannedPortions,
      plannedCost: plannedCostToday,
      plannedCostToday,
      budget: hotel.daily_budget,
      budgetVariancePct: hotel.daily_budget > 0 ? Math.round(((plannedCostToday - hotel.daily_budget) / hotel.daily_budget) * 1000) / 10 : 0,
      forecastProduction,
      forecastConsumption: Math.round(forecastConsumption * 10) / 10,
      expectedSurplus: Math.round(expectedSurplus * 10) / 10,
      expectedSurplusPct: forecastProduction > 0 ? Math.round((expectedSurplus / forecastProduction) * 1000) / 10 : 0,
      expectedWasteCost,
      forecastCost,
      efficiencyTodayPct: forecastProduction > 0 ? Math.round((forecastConsumption / forecastProduction) * 1000) / 10 : 0,
      efficiency7dPct: totalProduced7 > 0 ? Math.round((totalConsumed7 / totalProduced7) * 1000) / 10 : 0,
      wastePct7d: totalProduced7 > 0 ? Math.round((totalDiscarded7 / totalProduced7) * 1000) / 10 : 0,
      produced7d: totalProduced7,
      consumed7d: totalConsumed7,
      discarded7d: totalDiscarded7,
      wasteCost7d: roundMoney(wasteCost7),
      surplusCost7d: roundMoney(surplusCost7),
    },
    meals,
    weekly,
    wasteTrend,
    budgetChart,
    mealPerformance,
    alerts,
    recommendations,
    openProposals,
    historyDays,
  };
}

export interface WeeklyBudgetStatus {
  weekStart: string;
  weekEnd: string;
  actualCost: number;
  plannedCost: number;
  total: number;
  budget: number;
  variance: number;
  overPct: number;
  overBudget: boolean;
  closedDays: number;
  plannedDays: number;
}

export function weeklyBudgetStatus(db: DatabaseSync, hotel: Hotel): WeeklyBudgetStatus {
  const recipes = loadRecipes(db, hotel.id);
  const weekStart = weekStartMonday(DEMO_TODAY);
  const weekEnd = addDays(weekStart, 6);
  const costOf = (rid: string) => recipes.get(rid)?.costPerPortion ?? 0;
  const actualRows = db
    .prepare("SELECT recipe_id, produced FROM production WHERE hotel_id = ? AND date >= ? AND date < ? AND date <= ?")
    .all(hotel.id, weekStart, DEMO_TODAY, weekEnd) as unknown as Array<{ recipe_id: string; produced: number }>;
  const actualCost = roundMoney(actualRows.reduce((sum, row) => sum + row.produced * costOf(row.recipe_id), 0));
  const plannedRows = db
    .prepare("SELECT recipe_id, portions FROM plan_entries WHERE hotel_id = ? AND date >= ? AND date <= ?")
    .all(hotel.id, DEMO_TODAY, weekEnd) as unknown as Array<{ recipe_id: string; portions: number }>;
  const plannedCost = roundMoney(plannedRows.reduce((sum, row) => sum + row.portions * costOf(row.recipe_id), 0));
  const total = roundMoney(actualCost + plannedCost);
  const budget = hotel.weekly_budget;
  const variance = roundMoney(budget - total);
  const closedDays = db
    .prepare("SELECT COUNT(DISTINCT date) AS n FROM services WHERE hotel_id = ? AND date >= ? AND date < ? AND date <= ?")
    .get(hotel.id, weekStart, DEMO_TODAY, weekEnd) as { n: number };
  const plannedDays = db
    .prepare("SELECT COUNT(DISTINCT date) AS n FROM plan_entries WHERE hotel_id = ? AND date >= ? AND date <= ?")
    .get(hotel.id, DEMO_TODAY, weekEnd) as { n: number };
  return {
    weekStart,
    weekEnd,
    actualCost,
    plannedCost,
    total,
    budget,
    variance,
    overPct: budget > 0 ? Math.round(((total - budget) / budget) * 1000) / 10 : 0,
    overBudget: total > budget,
    closedDays: Number(closedDays.n),
    plannedDays: Number(plannedDays.n),
  };
}
