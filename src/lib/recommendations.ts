import type { DatabaseSync } from "node:sqlite";
import { DEMO_TODAY, MEALS, addDays, fmtDate } from "./dates";
import { loadRecipes, roundMoney } from "./costing";
import { forecastService } from "./forecast";
import { analyzeInventory } from "./inventory";
import { analyzeWaste } from "./waste";
import type { Hotel } from "./types";

export interface Recommendation {
  id: string;
  priority: "high" | "medium" | "low";
  category: "overproduction" | "inventory" | "budget" | "procurement" | "forecast";
  title: string;
  detail: string;
  impactAed: number | null;
  href: string;
}

export function generateRecommendations(db: DatabaseSync, hotel: Hotel): Recommendation[] {
  const recs: Recommendation[] = [];
  const waste = analyzeWaste(db, hotel, 7);
  const inventory = analyzeInventory(db, hotel);
  const recipes = loadRecipes(db, hotel.id);
  const tomorrow = addDays(DEMO_TODAY, 1);

  // 1 — Overproduction: dishes with the highest discarded cost.
  let count = 0;
  for (const row of waste.topWasteRecipes) {
    if (count >= 2) break;
    if (row.services < 2 || row.wastePct < 8) continue;
    count += 1;
    recs.push({
      id: `rec-overprod-${row.recipeId}`,
      priority: row.wastePct >= 12 || row.preventableCost >= 200 ? "high" : "medium",
      category: "overproduction",
      title: `Right-size ${row.name} (${row.mealType})`,
      detail: `${row.name} averaged ${Math.round(row.produced / row.services)} portions produced vs ${Math.round(row.consumed / row.services)} consumed over ${row.services} services — ${row.discarded} portions discarded (${row.wastePct}% of production). Trimming to forecast demand plus the 6% buffer would avoid about ${row.preventablePortions} surplus portions worth AED ${row.preventableCost.toFixed(0)} per week.`,
      impactAed: row.preventableCost,
      href: "/app/forecasting",
    });
  }

  // 2 — Tomorrow's plan vs forecast-recommended production.
  const planTomorrow = db
    .prepare(
      `SELECT pe.meal_type, pe.recipe_id, pe.portions
       FROM plan_entries pe WHERE pe.hotel_id = ? AND pe.date = ?`,
    )
    .all(hotel.id, tomorrow) as unknown as Array<{ meal_type: (typeof MEALS)[number]; recipe_id: string; portions: number }>;
  for (const meal of MEALS) {
    const rows = planTomorrow.filter((row) => row.meal_type === meal);
    if (rows.length === 0) continue;
    const guests = Number(
      (
        db
          .prepare("SELECT expected_guests FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?")
          .get(hotel.id, tomorrow, meal) as { expected_guests: number } | undefined
      )?.expected_guests ?? rows.length,
    );
    const forecast = forecastService(db, hotel, tomorrow, meal, { expectedGuests: guests });
    if (forecast.insufficientData) continue;
    const plannedPortions = rows.reduce((s, r) => s + r.portions, 0);
    const gap = plannedPortions - forecast.recommendedProduction;
    if (gap >= 15 && gap / Math.max(plannedPortions, 1) >= 0.08) {
      const costPerPortion = rows.reduce((s, r) => s + r.portions * (recipes.get(r.recipe_id)?.costPerPortion ?? 0), 0) / Math.max(plannedPortions, 1);
      const saving = roundMoney(gap * costPerPortion);
      recs.push({
        id: `rec-plan-${meal}`,
        priority: gap / Math.max(plannedPortions, 1) >= 0.15 ? "high" : "medium",
        category: "forecast",
        title: `Tomorrow's ${meal.toLowerCase()} plan is ${gap} portions above the forecast`,
        detail: `The saved ${fmtDate(tomorrow)} ${meal.toLowerCase()} plan has ${plannedPortions} portions for ${guests} expected guests, while the weighted forecast recommends ${forecast.recommendedProduction} portions (${forecast.forecastConsumption.toFixed(0)} expected consumption + ${(forecast.bufferPct * 100).toFixed(0)}% buffer, ${forecast.confidence}% confidence). Reducing production by ${gap} portions would save about AED ${saving.toFixed(0)}.`,
        impactAed: saving,
        href: `/app/planning?date=${tomorrow}&meal=${meal}`,
      });
    }
    if (forecast.confidence < 60) {
      recs.push({
        id: `rec-confidence-${meal}`,
        priority: "medium",
        category: "forecast",
        title: `Confirm guest count for tomorrow's ${meal.toLowerCase()}`,
        detail: `Demand per guest has varied enough that the ${meal.toLowerCase()} forecast for ${fmtDate(tomorrow)} is only ${forecast.confidence}% confident. Re-check the guest count the evening before production.`,
        impactAed: null,
        href: "/app/forecasting",
      });
    }
  }

  // 3 — Budget pressure today.
  const plannedTodayRows = db
    .prepare("SELECT recipe_id, portions FROM plan_entries WHERE hotel_id = ? AND date = ?")
    .all(hotel.id, DEMO_TODAY) as unknown as Array<{ recipe_id: string; portions: number }>;
  const plannedTodayCost = plannedTodayRows.reduce((s, r) => s + r.portions * (recipes.get(r.recipe_id)?.costPerPortion ?? 0), 0);
  if (plannedTodayCost > hotel.daily_budget) {
    const over = roundMoney(plannedTodayCost - hotel.daily_budget);
    recs.push({
      id: "rec-budget-today",
      priority: "high",
      category: "budget",
      title: `Today's plan is AED ${over.toFixed(0)} over the daily budget`,
      detail: `Today's saved plan costs AED ${plannedTodayCost.toFixed(0)} against a daily food budget of AED ${hotel.daily_budget.toFixed(0)} (${((over / hotel.daily_budget) * 100).toFixed(0)}% over). Run the budget-aware optimizer to right-size overestimated production and substitute costly dishes.`,
      impactAed: over,
      href: "/app/planning",
    });
  }

  // 4 — Expiring stock.
  if (inventory.expiring.length > 0) {
    const soon = inventory.expiring[0];
    recs.push({
      id: "rec-expiring",
      priority: soon.daysToExpiry <= 1 ? "high" : "medium",
      category: "inventory",
      title: `${inventory.expiring.length} ingredient${inventory.expiring.length === 1 ? "" : "s"} expiring within 3 days`,
      detail: `${inventory.expiring.map((i) => `${i.name} (${i.stockQty} ${i.unit}, ${i.daysToExpiry === 0 ? "expires today" : `${i.daysToExpiry}d left`})`).slice(0, 5).join(", ")}. AED ${inventory.expiringValueAtRisk.toFixed(0)} of stock is at risk — prioritise these in the next services and avoid re-ordering them.`,
      impactAed: inventory.expiringValueAtRisk,
      href: "/app/inventory",
    });
  }

  // 5 — Procurement priority.
  if (inventory.procurement.length > 0) {
    const first = inventory.procurement[0];
    recs.push({
      id: "rec-procurement",
      priority: "medium",
      category: "procurement",
      title: `Order ${first.name} first — ${first.supplier} needs ${first.leadDays} day${first.leadDays === 1 ? "" : "s"} lead time`,
      detail: `${inventory.procurement.length} ingredient${inventory.procurement.length === 1 ? "" : "s"} fall short of the planned ${inventory.scope.days.length}-day requirement (total AED ${inventory.totalProcurementCost.toFixed(0)}). ${first.name}: buy ${first.qty} ${first.unit} (AED ${first.cost.toFixed(0)}) from ${first.supplier}, needed by ${fmtDate(first.neededBy)}. Purchasing requires your approval in the proposal workflow — nothing is ordered automatically.`,
      impactAed: null,
      href: "/app/inventory",
    });
  }

  const rank = { high: 0, medium: 1, low: 2 } as const;
  recs.sort((a, b) => rank[a.priority] - rank[b.priority] || (b.impactAed ?? 0) - (a.impactAed ?? 0));
  return recs;
}
