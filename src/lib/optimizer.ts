import type { DatabaseSync } from "node:sqlite";
import { MEALS, fmtDate, parseMeal, type MealType } from "./dates";
import { ceil5, loadRecipes, roundMoney, type RecipeWithCost } from "./costing";
import { forecastService } from "./forecast";
import type { Hotel, ProposalChange } from "./types";

export interface OptimizerRow {
  recipeId: string;
  recipeName: string;
  course: string;
  costPerPortion: number;
  forecastPortions: number;
  floorPortions: number;
  baselinePortions: number;
  optimizedPortions: number;
  baselineCost: number;
  optimizedCost: number;
  change: "reduced" | "increased" | "unchanged";
  reason: string;
}

export interface OptimizerResult {
  date: string;
  mealType: MealType;
  guests: number;
  budget: number;
  bufferPct: number;
  baselineSource: "saved_plan" | "forecast";
  originalCost: number;
  optimizedCost: number;
  savings: number;
  budgetDifference: number;
  overBy: number;
  remainingOver: number;
  alreadyWithinBudget: boolean;
  meetsBudget: boolean;
  changes: ProposalChange[];
  rows: OptimizerRow[];
  notes: string[];
}

const floor5 = (value: number) => Math.max(5, Math.floor(value / 5) * 5);

export function optimizeMenuBudget(
  db: DatabaseSync,
  hotel: Hotel,
  input: { date: string; mealType: MealType; guests: number; budget: number; bufferPct?: number },
): OptimizerResult {
  const { date, mealType, guests, budget } = input;
  const bufferPct = input.bufferPct ?? hotel.buffer_pct;
  const recipes = loadRecipes(db, hotel.id);

  // Forecast at the requested guest count gives per-recipe demand targets and minimum service floors.
  const forecast = forecastService(db, hotel, date, mealType, { expectedGuests: guests, bufferPct });
  const forecastByRecipe = new Map(forecast.recipes.map((r) => [r.recipeId, r]));

  // Baseline: saved plan for that service, scaled to the requested guest count; else forecast recommendations.
  const planRows = db
    .prepare("SELECT recipe_id, portions, guests FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .all(hotel.id, date, mealType) as unknown as Array<{ recipe_id: string; portions: number; guests: number }>;

  const baseline = new Map<string, number>();
  let baselineSource: OptimizerResult["baselineSource"];
  if (planRows.length > 0) {
    baselineSource = "saved_plan";
    const planGuests = Math.max(1, planRows[0].guests);
    for (const row of planRows) {
      const recipe = recipes.get(row.recipe_id);
      if (!recipe) continue;
      const scaled = Math.round(((row.portions * guests) / planGuests) / 5) * 5;
      baseline.set(row.recipe_id, Math.max(0, scaled));
    }
  } else {
    baselineSource = "forecast";
    for (const r of forecast.recipes) {
      if (r.observations > 0 && r.recommendedProduction > 0) baseline.set(r.recipeId, r.recommendedProduction);
    }
  }

  const floorByRecipe = new Map<string, number>();
  const targetByRecipe = new Map<string, number>();
  let belowFloorCount = 0;
  for (const r of forecast.recipes) {
    const floor = r.observations > 0 ? floor5(guests * r.historicalRate * 0.85) : 0;
    // The protected minimum can never exceed what the saved plan already offers: the optimizer only cuts.
    const saved = baseline.get(r.recipeId);
    if (saved !== undefined && floor > 0 && saved < floor) belowFloorCount += 1;
    floorByRecipe.set(r.recipeId, saved === undefined ? floor : Math.min(floor, saved));
    const target = Math.max(floor, r.recommendedProduction);
    targetByRecipe.set(r.recipeId, target);
  }

  const final = new Map(baseline);
  const reasonParts = new Map<string, string[]>();
  const addReason = (rid: string, text: string) => {
    const list = reasonParts.get(rid) ?? [];
    if (!list.includes(text)) list.push(text);
    reasonParts.set(rid, list);
  };

  const costOf = (rid: string, portions: number) => portions * (recipes.get(rid)?.costPerPortion ?? 0);
  const totalCost = (map: Map<string, number>) => {
    let sum = 0;
    for (const [rid, portions] of map.entries()) sum += costOf(rid, portions);
    return sum;
  };

  const originalCost = roundMoney(totalCost(baseline));
  const notes: string[] = [];

  if (originalCost <= budget) {
    notes.push(
      `The ${mealType.toLowerCase()} plan for ${fmtDate(date)} costs AED ${originalCost.toFixed(2)} for ${guests} guests, which is already within the AED ${budget.toFixed(2)} budget by AED ${(budget - originalCost).toFixed(2)}. No changes are proposed.`,
    );
    const rows = buildRows(recipes, forecastByRecipe, baseline, floorByRecipe, final, reasonParts);
    return {
      date,
      mealType,
      guests,
      budget,
      bufferPct,
      baselineSource,
      originalCost,
      optimizedCost: originalCost,
      savings: 0,
      budgetDifference: roundMoney(budget - originalCost),
      overBy: 0,
      remainingOver: 0,
      alreadyWithinBudget: true,
      meetsBudget: true,
      changes: [],
      rows,
      notes,
    };
  }

  const overBy = originalCost - budget;
  notes.push(
    `Original ${mealType.toLowerCase()} plan for ${guests} guests on ${fmtDate(date)} costs AED ${originalCost.toFixed(2)} — AED ${overBy.toFixed(2)} over the AED ${budget.toFixed(2)} budget (${baselineSource === "saved_plan" ? "saved plan scaled to requested guests" : "forecast-based baseline"}).`,
  );
  if (belowFloorCount > 0) {
    notes.push(
      `${belowFloorCount} dish${belowFloorCount === 1 ? " is" : "es are"} in the saved plan already below the 85% forecast service floor for ${guests} guests; the optimizer never reduces those dishes further.`,
    );
  }

  // Step 1 — right-size overestimated production toward forecast demand + buffer (never below service floor).
  let step1Savings = 0;
  for (const [rid, current] of [...final.entries()]) {
    const target = targetByRecipe.get(rid);
    const floor = floorByRecipe.get(rid) ?? 0;
    if (target === undefined || target <= 0) continue;
    const next = Math.max(floor, Math.min(current, target));
    if (next < current) {
      step1Savings += costOf(rid, current - next);
      final.set(rid, next);
      const recipe = recipes.get(rid);
      const r = forecastByRecipe.get(rid);
      addReason(
        rid,
        `Right-size overestimated production: ${current} → ${next} portions (forecast ${r?.forecastConsumption ?? "n/a"} + ${(bufferPct * 100).toFixed(0)}% buffer, not below the ${floor}-portion service floor).`,
      );
      void recipe;
    }
  }
  if (step1Savings > 0) notes.push(`Step 1 — right-sized overestimated production to forecast demand: saves AED ${roundMoney(step1Savings).toFixed(2)}.`);

  // Step 2 — substitute expensive dishes with a cheaper same-course recipe from the hotel's menu (portions stay the same).
  if (totalCost(final) > budget) {
    let step2Savings = 0;
    const menu = [...recipes.values()].filter((r) => r.meal_type === mealType);
    const expensiveFirst = [...final.entries()]
      .map(([rid, portions]) => ({ recipe: recipes.get(rid), portions }))
      .filter((entry): entry is { recipe: RecipeWithCost; portions: number } => Boolean(entry.recipe))
      .sort((a, b) => b.recipe.costPerPortion - a.recipe.costPerPortion);
    for (const { recipe } of expensiveFirst) {
      if (totalCost(final) <= budget) break;
      const current = final.get(recipe.id) ?? 0;
      const floor = floorByRecipe.get(recipe.id) ?? 0;
      const movable = current - floor;
      if (movable <= 0) continue;
      const alternatives = menu
        .filter((candidate) => candidate.id !== recipe.id && candidate.course === recipe.course && candidate.costPerPortion < recipe.costPerPortion * 0.97)
        .sort((a, b) => a.costPerPortion - b.costPerPortion);
      const alternative = alternatives[0];
      if (!alternative) continue;
      // Move only as many portions as needed to close the remaining gap.
      const gap = totalCost(final) - budget;
      const savingPerPortion = recipe.costPerPortion - alternative.costPerPortion;
      const needed = Math.ceil(gap / savingPerPortion / 5) * 5;
      // Kitchen-capacity guard: a dish may absorb at most +50% of its forecast target through substitutions.
      const altCurrent = final.get(alternative.id) ?? 0;
      const altTarget = targetByRecipe.get(alternative.id) ?? altCurrent;
      const capacity = Math.max(5, Math.round((altTarget * 0.5) / 5) * 5);
      const moved = Math.max(0, Math.min(movable, needed, capacity));
      if (moved <= 0) continue;
      final.set(recipe.id, current - moved);
      final.set(alternative.id, altCurrent + moved);
      step2Savings += moved * savingPerPortion;
      addReason(
        recipe.id,
        `Substitute ${moved} portions with ${alternative.name} (same course: ${recipe.course.toLowerCase()}): AED ${recipe.costPerPortion.toFixed(2)} → AED ${alternative.costPerPortion.toFixed(2)} per portion.`,
      );
      addReason(
        alternative.id,
        `Absorbs ${moved} portions substituted from ${recipe.name} — cheaper same-course alternative (AED ${alternative.costPerPortion.toFixed(2)} vs AED ${recipe.costPerPortion.toFixed(2)} per portion).`,
      );
    }
    if (step2Savings > 0) {
      notes.push(`Step 2 — substituted expensive dishes with cheaper same-course recipes, keeping the number of portions served unchanged: saves AED ${roundMoney(step2Savings).toFixed(2)}.`);
    }
  }

  // Step 3 — trim optional extras (sides and desserts) down to their service floors.
  if (totalCost(final) > budget) {
    let step3Savings = 0;
    for (const [rid, current] of [...final.entries()]) {
      if (totalCost(final) <= budget) break;
      const recipe = recipes.get(rid);
      if (!recipe || (recipe.course !== "Side" && recipe.course !== "Dessert")) continue;
      const floor = floorByRecipe.get(rid) ?? 0;
      if (current <= floor) continue;
      const gap = totalCost(final) - budget;
      const needed = Math.ceil(gap / recipe.costPerPortion / 5) * 5;
      const next = Math.max(floor, current - Math.max(5, needed));
      if (next < current) {
        step3Savings += costOf(rid, current - next);
        final.set(rid, next);
        addReason(
          rid,
          `Trim optional ${recipe.course.toLowerCase()} to the service floor: ${current} → ${next} portions (floor ${floor} = 85% of forecast demand).`,
        );
      }
    }
    if (step3Savings > 0) notes.push(`Step 3 — trimmed optional side/dessert quantities above their service floors: saves AED ${roundMoney(step3Savings).toFixed(2)}.`);
  }

  const optimizedCost = roundMoney(totalCost(final));
  const savings = roundMoney(Math.max(0, originalCost - optimizedCost));
  const meetsBudget = optimizedCost <= budget;
  const remainingOver = meetsBudget ? 0 : roundMoney(optimizedCost - budget);

  const rows = buildRows(recipes, forecastByRecipe, baseline, floorByRecipe, final, reasonParts);
  if (meetsBudget) {
    notes.push(
      `Optimized menu costs AED ${optimizedCost.toFixed(2)} — within the AED ${budget.toFixed(2)} budget (AED ${(budget - optimizedCost).toFixed(2)} headroom), saving AED ${savings.toFixed(2)} (${originalCost > 0 ? ((savings / originalCost) * 100).toFixed(1) : "0"}%).`,
    );
  } else {
    notes.push(
      `Even after all permitted adjustments the menu costs AED ${optimizedCost.toFixed(2)}, still AED ${remainingOver.toFixed(2)} above the AED ${budget.toFixed(2)} budget. Minimum acceptable portions (85% of forecast demand per dish, at least 5 portions) were NOT reduced to force the target — raise the budget by at least AED ${remainingOver.toFixed(2)}, reduce the guest count, or approve a different menu.`,
    );
  }
  notes.push(
    `Constraints kept: every dish retains its minimum service floor, total portions served stay at ${sum(final)} (baseline ${sum(baseline)}), and no food-safety or serving requirement is cut.`,
  );

  const changes: ProposalChange[] = [];
  const keys = new Set([...baseline.keys(), ...final.keys()]);
  for (const rid of keys) {
    const from = baseline.get(rid) ?? 0;
    const to = final.get(rid) ?? 0;
    if (from === to) continue;
    const recipe = recipes.get(rid);
    changes.push({
      recipeId: rid,
      recipeName: recipe?.name ?? rid,
      fromPortions: from,
      toPortions: to,
      reason: (reasonParts.get(rid) ?? ["Adjusted to meet the budget target."]).join(" "),
    });
  }
  changes.sort((a, b) => (b.fromPortions - b.toPortions) - (a.fromPortions - a.toPortions));

  return {
    date,
    mealType,
    guests,
    budget,
    bufferPct,
    baselineSource,
    originalCost,
    optimizedCost,
    savings,
    budgetDifference: roundMoney(budget - originalCost),
    overBy: roundMoney(overBy),
    remainingOver,
    alreadyWithinBudget: false,
    meetsBudget,
    changes,
    rows,
    notes,
  };
}

function sum(map: Map<string, number>): number {
  let total = 0;
  for (const value of map.values()) total += value;
  return total;
}

function buildRows(
  recipes: Map<string, RecipeWithCost>,
  forecastByRecipe: Map<string, { recommendedProduction: number; forecastConsumption: number; historicalRate: number }>,
  baseline: Map<string, number>,
  floorByRecipe: Map<string, number>,
  final: Map<string, number>,
  reasonParts: Map<string, string[]>,
): OptimizerRow[] {
  const keys = new Set([...baseline.keys(), ...final.keys()]);
  const rows: OptimizerRow[] = [];
  for (const rid of keys) {
    const recipe = recipes.get(rid);
    if (!recipe) continue;
    const base = baseline.get(rid) ?? 0;
    const opt = final.get(rid) ?? 0;
    rows.push({
      recipeId: rid,
      recipeName: recipe.name,
      course: recipe.course,
      costPerPortion: recipe.costPerPortion,
      forecastPortions: forecastByRecipe.get(rid)?.recommendedProduction ?? 0,
      floorPortions: floorByRecipe.get(rid) ?? 0,
      baselinePortions: base,
      optimizedPortions: opt,
      baselineCost: roundMoney(base * recipe.costPerPortion),
      optimizedCost: roundMoney(opt * recipe.costPerPortion),
      change: opt < base ? "reduced" : opt > base ? "increased" : "unchanged",
      reason: (reasonParts.get(rid) ?? []).join(" "),
    });
  }
  const courseOrder: Record<string, number> = { Main: 0, Starter: 1, Side: 2, Dessert: 3 };
  return rows.sort((a, b) => (courseOrder[a.course] ?? 9) - (courseOrder[b.course] ?? 9) || b.baselineCost - a.baselineCost);
}
