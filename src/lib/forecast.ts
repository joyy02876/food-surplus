import type { DatabaseSync } from "node:sqlite";
import { MEALS, dayOfWeek, weekdayName, type MealType } from "./dates";
import { ceil5, clamp, loadRecipes, roundMoney, type RecipeWithCost } from "./costing";
import type { Hotel } from "./types";

interface ServiceHistory {
  date: string;
  guests: number;
  produced: number;
  consumed: number;
  discarded: number;
}

export interface RecipeForecast {
  recipeId: string;
  name: string;
  course: string;
  costPerPortion: number;
  observations: number;
  historicalRate: number;
  forecastConsumption: number;
  recommendedProduction: number;
  historicalSurplusPct: number | null;
  historicalDiscardPct: number | null;
  recommendedCost: number;
}

export interface ServiceForecast {
  date: string;
  mealType: MealType;
  expectedGuests: number;
  guestsSource: "input" | "history" | "none";
  bufferPct: number;
  observations: number;
  weekdayMatched: boolean;
  weekdayFactor: number;
  ratePerGuest: number;
  baseRatePerGuest: number;
  forecastConsumption: number;
  recommendedProduction: number;
  expectedSurplus: number;
  expectedSurplusPct: number;
  recommendedCost: number;
  confidence: number;
  insufficientData: boolean;
  historical: {
    windowSize: number;
    avgGuests: number;
    avgProduced: number;
    avgConsumed: number;
    avgSurplus: number;
    avgSurplusPct: number;
    avgDiscarded: number;
    wastePct: number;
    efficiencyPct: number;
    sameWeekday: {
      date: string;
      guests: number;
      produced: number;
      consumed: number;
      discarded: number;
      surplusPct: number;
    } | null;
  };
  recipes: RecipeForecast[];
  reasons: string[];
  warnings: string[];
}

function loadServiceHistory(db: DatabaseSync, hotelId: string, mealType: MealType, beforeDate: string): ServiceHistory[] {
  const rows = db
    .prepare(
      `SELECT s.date AS date, COALESCE(s.actual_guests, s.expected_guests) AS guests,
              COALESCE(SUM(p.produced), 0) AS produced,
              COALESCE(SUM(p.consumed), 0) AS consumed,
              COALESCE(SUM(p.discarded), 0) AS discarded
       FROM services s
       JOIN production p ON p.service_id = s.id
       WHERE s.hotel_id = ? AND s.meal_type = ? AND s.status = 'closed' AND s.date < ?
       GROUP BY s.id
       ORDER BY s.date DESC`,
    )
    .all(hotelId, mealType, beforeDate) as unknown as ServiceHistory[];
  return rows;
}

function weight(index: number): number {
  return Math.max(0.55, 1 - index * 0.06);
}

export function forecastService(
  db: DatabaseSync,
  hotel: Hotel,
  date: string,
  mealType: MealType,
  opts: { expectedGuests?: number; bufferPct?: number } = {},
): ServiceForecast {
  const bufferPct = opts.bufferPct ?? hotel.buffer_pct;
  const history = loadServiceHistory(db, hotel.id, mealType, date);
  const recipes = loadRecipes(db, hotel.id);
  const targetDow = dayOfWeek(date);

  const forecastRecipes = (guestCount: number): RecipeForecast[] => {
    if (guestCount <= 0) return [];
    const rows = db
      .prepare(
        `SELECT recipe_id, date, guests, produced, consumed, discarded
         FROM production
         WHERE hotel_id = ? AND meal_type = ? AND date < ?
         ORDER BY date DESC`,
      )
      .all(hotel.id, mealType, date) as unknown as Array<{
      recipe_id: string;
      date: string;
      guests: number;
      produced: number;
      consumed: number;
      discarded: number;
    }>;
    const byRecipe = new Map<string, typeof rows>();
    for (const row of rows) {
      const list = byRecipe.get(row.recipe_id) ?? [];
      if (list.length < 10) list.push(row);
      byRecipe.set(row.recipe_id, list);
    }
    const out: RecipeForecast[] = [];
    for (const recipe of recipes.values()) {
      if (recipe.meal_type !== mealType) continue;
      const list = byRecipe.get(recipe.id) ?? [];
      if (list.length === 0) {
        out.push({
          recipeId: recipe.id,
          name: recipe.name,
          course: recipe.course,
          costPerPortion: recipe.costPerPortion,
          observations: 0,
          historicalRate: 0,
          forecastConsumption: 0,
          recommendedProduction: 0,
          historicalSurplusPct: null,
          historicalDiscardPct: null,
          recommendedCost: 0,
        });
        continue;
      }
      let wSum = 0;
      let rateSum = 0;
      let producedSum = 0;
      let consumedSum = 0;
      let discardedSum = 0;
      list.forEach((row, index) => {
        const w = weight(index);
        wSum += w;
        rateSum += w * (row.consumed / Math.max(row.guests, 1));
        producedSum += row.produced;
        consumedSum += row.consumed;
        discardedSum += row.discarded;
      });
      const historicalRate = wSum > 0 ? rateSum / wSum : 0;
      const forecastConsumption = guestCount * historicalRate;
      const recommendedProduction = ceil5(forecastConsumption * (1 + bufferPct));
      out.push({
        recipeId: recipe.id,
        name: recipe.name,
        course: recipe.course,
        costPerPortion: recipe.costPerPortion,
        observations: list.length,
        historicalRate: Math.round(historicalRate * 1000) / 1000,
        forecastConsumption: Math.round(forecastConsumption * 10) / 10,
        recommendedProduction,
        historicalSurplusPct:
          producedSum > 0 ? Math.round(((producedSum - consumedSum) / producedSum) * 1000) / 10 : null,
        historicalDiscardPct: producedSum > 0 ? Math.round((discardedSum / producedSum) * 1000) / 10 : null,
        recommendedCost: roundMoney(recommendedProduction * recipe.costPerPortion),
      });
    }
    return out.sort((a, b) => b.recommendedProduction - a.recommendedProduction);
  };

  if (history.length < 2) {
    const expectedGuests =
      opts.expectedGuests !== undefined && opts.expectedGuests > 0
        ? Math.round(opts.expectedGuests)
        : Number(
            (
              db
                .prepare("SELECT expected_guests FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?")
                .get(hotel.id, date, mealType) as { expected_guests: number } | undefined
            )?.expected_guests ?? 0,
          );
    return {
      date,
      mealType,
      expectedGuests,
      guestsSource: opts.expectedGuests ? "input" : expectedGuests > 0 ? "history" : "none",
      bufferPct,
      observations: history.length,
      weekdayMatched: false,
      weekdayFactor: 1,
      ratePerGuest: 0,
      baseRatePerGuest: 0,
      forecastConsumption: 0,
      recommendedProduction: 0,
      expectedSurplus: 0,
      expectedSurplusPct: 0,
      recommendedCost: 0,
      confidence: 20,
      insufficientData: true,
      historical: {
        windowSize: 0,
        avgGuests: 0,
        avgProduced: 0,
        avgConsumed: 0,
        avgSurplus: 0,
        avgSurplusPct: 0,
        avgDiscarded: 0,
        wastePct: 0,
        efficiencyPct: 0,
        sameWeekday: null,
      },
      recipes: [],
      reasons: [],
      warnings: [
        `Only ${history.length} closed ${mealType.toLowerCase()} service(s) exist before ${date}. At least 2 are required for a historical forecast, so no production figure is recommended.`,
      ],
    };
  }

  const comparable = history.slice(0, 10);
  let wSum = 0;
  let rateSum = 0;
  let producedSum = 0;
  let consumedSum = 0;
  let discardedSum = 0;
  let guestsSum = 0;
  const rates: number[] = [];
  comparable.forEach((svc, index) => {
    const w = weight(index);
    const rate = svc.consumed / Math.max(svc.guests, 1);
    rates.push(rate);
    wSum += w;
    rateSum += w * rate;
    producedSum += svc.produced;
    consumedSum += svc.consumed;
    discardedSum += svc.discarded;
    guestsSum += svc.guests;
  });
  const baseRate = rateSum / wSum;

  // Day-of-week adjustment uses all available same-weekday services (up to the last 5 weeks),
  // not just the 10-service recency window, because 10 services only span ~3 days per meal.
  const sameWeekdayHistory = history
    .filter((svc) => dayOfWeek(svc.date) === targetDow)
    .slice(0, 5);
  const weekdayMatched = sameWeekdayHistory.length >= 2;
  let weekdayRate = baseRate;
  if (weekdayMatched) {
    let ww = 0;
    let wr = 0;
    sameWeekdayHistory.forEach((svc, index) => {
      const w = weight(index);
      ww += w;
      wr += w * (svc.consumed / Math.max(svc.guests, 1));
    });
    weekdayRate = wr / ww;
  }
  const rate = weekdayMatched ? 0.6 * weekdayRate + 0.4 * baseRate : baseRate;

  // Expected guest count: explicit input wins, otherwise history for the same weekday.
  let expectedGuests: number;
  let guestsSource: ServiceForecast["guestsSource"];
  if (opts.expectedGuests !== undefined && Number.isFinite(opts.expectedGuests) && opts.expectedGuests > 0) {
    expectedGuests = Math.round(opts.expectedGuests);
    guestsSource = "input";
  } else {
    const dowHistory = history.filter((svc) => dayOfWeek(svc.date) === targetDow).slice(0, 4);
    const pool = dowHistory.length > 0 ? dowHistory : history.slice(0, 5);
    let gw = 0;
    let gs = 0;
    pool.forEach((svc, index) => {
      const w = weight(index);
      gw += w;
      gs += w * svc.guests;
    });
    expectedGuests = Math.max(1, Math.round(gs / gw));
    guestsSource = "history";
  }

  const forecastConsumption = expectedGuests * rate;
  const recommendedProduction = ceil5(forecastConsumption * (1 + bufferPct));
  const expectedSurplus = recommendedProduction - forecastConsumption;
  const recipeForecasts = forecastRecipes(expectedGuests);
  const recommendedCost = roundMoney(
    recipeForecasts.reduce((sum, item) => sum + item.recommendedCost, 0),
  );

  const meanRate = rates.reduce((a, b) => a + b, 0) / rates.length;
  const variance = rates.reduce((sum, value) => sum + (value - meanRate) ** 2, 0) / rates.length;
  const cv = meanRate > 0 ? Math.sqrt(variance) / meanRate : 0;
  const confidence = Math.round(
    clamp(48 + 5 * Math.min(history.length, 7) + 25 * Math.max(0, 1 - cv * 3) - (weekdayMatched ? 0 : 6), 30, 95),
  );

  const recentSameWeekday = history.find((svc) => dayOfWeek(svc.date) === targetDow) ?? null;
  const avgProduced = producedSum / comparable.length;
  const avgConsumed = consumedSum / comparable.length;
  const avgGuests = guestsSum / comparable.length;
  const avgSurplus = avgProduced - avgConsumed;
  const weekdayNameStr = weekdayName(date);

  const reasons = [
    `Weighted average of the last ${comparable.length} closed ${mealType.toLowerCase()} services (newest ×${weight(0).toFixed(2)}, oldest ×${weight(comparable.length - 1).toFixed(2)}): ${baseRate.toFixed(2)} portions consumed per guest.`,
  ];
  if (weekdayMatched) {
    const pct = ((weekdayRate / Math.max(baseRate, 0.0001) - 1) * 100).toFixed(0);
    reasons.push(
      `${weekdayNameStr} services (${sameWeekdayHistory.length} closed ${weekdayNameStr} services) average ${weekdayRate.toFixed(2)} portions per guest, ${Math.abs(Number(pct))}% ${Number(pct) >= 0 ? "above" : "below"} the overall rate — blended 60/40 with the recency-weighted average.`,
    );
  } else {
    reasons.push(`Fewer than 2 recent ${weekdayNameStr} services, so no day-of-week adjustment was applied.`);
  }
  reasons.push(
    guestsSource === "input"
      ? `Guest count ${expectedGuests.toLocaleString("en-US")} supplied as input.`
      : `Expected guests estimated from recent ${weekdayNameStr} history (${expectedGuests.toLocaleString("en-US")} guests).`,
  );
  reasons.push(
    `Safety buffer ${(bufferPct * 100).toFixed(0)}%: ${forecastConsumption.toFixed(1)} forecast portions × ${(1 + bufferPct).toFixed(2)} = ${recommendedProduction} portions, rounded up to 5-portion increments.`,
  );

  const warnings: string[] = [];
  if (history.length < 7) warnings.push(`Only ${history.length} closed services available — confidence is limited.`);
  if (cv > 0.12) warnings.push(`Consumption per guest varies by ±${(cv * 100).toFixed(0)}% across the window, widening the uncertainty band.`);
  if (weekdayMatched && Math.abs(weekdayRate / Math.max(baseRate, 0.0001) - 1) > 0.12) {
    warnings.push(`${weekdayNameStr} demand differs materially from the weekly average — treat the day-of-week factor with care.`);
  }

  return {
    date,
    mealType,
    expectedGuests,
    guestsSource,
    bufferPct,
    observations: history.length,
    weekdayMatched,
    weekdayFactor: weekdayMatched ? Math.round((weekdayRate / Math.max(baseRate, 0.0001)) * 100) / 100 : 1,
    ratePerGuest: Math.round(rate * 1000) / 1000,
    baseRatePerGuest: Math.round(baseRate * 1000) / 1000,
    forecastConsumption: Math.round(forecastConsumption * 10) / 10,
    recommendedProduction,
    expectedSurplus: Math.round(expectedSurplus * 10) / 10,
    expectedSurplusPct: Math.round((expectedSurplus / Math.max(recommendedProduction, 1)) * 1000) / 10,
    recommendedCost,
    confidence,
    insufficientData: false,
    historical: {
      windowSize: comparable.length,
      avgGuests: Math.round(avgGuests),
      avgProduced: Math.round(avgProduced * 10) / 10,
      avgConsumed: Math.round(avgConsumed * 10) / 10,
      avgSurplus: Math.round(avgSurplus * 10) / 10,
      avgSurplusPct: Math.round((avgSurplus / Math.max(avgProduced, 1)) * 1000) / 10,
      avgDiscarded: Math.round((discardedSum / comparable.length) * 10) / 10,
      wastePct: Math.round((discardedSum / Math.max(producedSum, 1)) * 1000) / 10,
      efficiencyPct: Math.round((consumedSum / Math.max(producedSum, 1)) * 1000) / 10,
      sameWeekday: recentSameWeekday
        ? {
            date: recentSameWeekday.date,
            guests: recentSameWeekday.guests,
            produced: recentSameWeekday.produced,
            consumed: recentSameWeekday.consumed,
            discarded: recentSameWeekday.discarded,
            surplusPct: Math.round(((recentSameWeekday.produced - recentSameWeekday.consumed) / Math.max(recentSameWeekday.produced, 1)) * 1000) / 10,
          }
        : null,
    },
    recipes: recipeForecasts,
    reasons,
    warnings,
  };
}

export function forecastDay(
  db: DatabaseSync,
  hotel: Hotel,
  date: string,
  opts: { bufferPct?: number } = {},
): ServiceForecast[] {
  return MEALS.map((meal) => forecastService(db, hotel, date, meal, { bufferPct: opts.bufferPct }));
}

/** Cost per portion of a meal's planned menu, weighted by planned portions (for surplus cost estimates). */
export function plannedCostPerPortion(db: DatabaseSync, hotelId: string, date: string, mealType: MealType): number {
  const rows = db
    .prepare(
      `SELECT pe.recipe_id, pe.portions FROM plan_entries pe WHERE pe.hotel_id = ? AND pe.date = ? AND pe.meal_type = ?`,
    )
    .all(hotelId, date, mealType) as unknown as Array<{ recipe_id: string; portions: number }>;
  if (rows.length === 0) return 0;
  const recipes = loadRecipes(db, hotelId);
  let portions = 0;
  let cost = 0;
  for (const row of rows) {
    const recipe: RecipeWithCost | undefined = recipes.get(row.recipe_id);
    if (!recipe) continue;
    portions += row.portions;
    cost += row.portions * recipe.costPerPortion;
  }
  return portions > 0 ? cost / portions : 0;
}
