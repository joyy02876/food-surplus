import type { Dish, Service, Weekday } from "./types";

export interface ServiceContext {
  date: string;
  weekday: Weekday;
  serviceType: string;
}

export interface DishForecast {
  dishId: string;
  dishName: string;
  category: Dish["category"];
  habit: number;
  rate: number;
  predicted: number;
  recommended: number;
  bufferPct: number;
  confidence: number;
  sampleSize: number;
  sameWeekdayCount: number;
  gapPortions: number;
  avoidedKg: number;
  avoidedCost: number;
  reasons: string[];
}

export const BUFFER_PCT = 0.06;

export function confidenceLabel(confidence: number): string {
  if (confidence >= 86) return "High";
  if (confidence >= 75) return "Medium-high";
  return "Moderate";
}

export function forecastDish(
  dish: Dish,
  guests: number,
  ctx: ServiceContext,
  services: Service[],
): DishForecast {
  const comparable = services
    .filter(
      (s) =>
        s.status === "completed" &&
        s.serviceType === ctx.serviceType &&
        !!s.consumed &&
        !!s.actualGuests,
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10);

  const rows = comparable
    .map((service, index) => ({
      service,
      rate: (service.consumed?.[dish.id] ?? 0) / (service.actualGuests || 1),
      weight: (service.weekday === ctx.weekday ? 2 : 1) * Math.max(0.6, 1 - index * 0.05),
    }))
    .filter((row) => row.rate > 0);

  const weightSum = rows.reduce((sum, row) => sum + row.weight, 0) || 1;
  const avgRate = rows.reduce((sum, row) => sum + row.rate * row.weight, 0) / weightSum;
  const rates = rows.map((row) => row.rate);
  const mean = rates.reduce((a, b) => a + b, 0) / (rates.length || 1);
  const variance = rates.reduce((a, b) => a + (b - mean) ** 2, 0) / (rates.length || 1);
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  const confidence = Math.round(
    Math.min(93, Math.max(55, 45 + 5 * Math.min(rows.length, 8) + 20 * Math.max(0, 1 - cv))),
  );

  const prediction = Math.round(guests * avgRate);
  const recommended = Math.max(5, Math.ceil((prediction * (1 + BUFFER_PCT)) / 5) * 5);
  const habit = dish.habitByWeekday[ctx.weekday] ?? dish.habitByWeekday.Friday;
  const gapPortions = Math.max(0, habit - recommended);
  const sameWeekdayCount = rows.filter((row) => row.service.weekday === ctx.weekday).length;

  const reasons = [
    `${guests} guests are expected for ${ctx.weekday} ${ctx.serviceType.toLowerCase()}.`,
    `Comparable services averaged ${avgRate.toFixed(2)} portions per guest (${rows.length} services${
      sameWeekdayCount > 0 ? `, ${sameWeekdayCount} on ${ctx.weekday}` : ""
    }).`,
    "A 6% replenishment buffer is added on top of predicted consumption.",
  ];
  if (habit > recommended) {
    reasons.push(
      `The current kitchen habit would prepare ${habit} portions — ${Math.round(
        (habit / recommended - 1) * 100,
      )}% above this plan.`,
    );
  }

  return {
    dishId: dish.id,
    dishName: dish.name,
    category: dish.category,
    habit,
    rate: avgRate,
    predicted: prediction,
    recommended,
    bufferPct: BUFFER_PCT,
    confidence,
    sampleSize: rows.length,
    sameWeekdayCount,
    gapPortions,
    avoidedKg: Math.round(gapPortions * dish.kgPerPortion * 10) / 10,
    avoidedCost: gapPortions * dish.costPerPortion,
    reasons,
  };
}

export interface PlanTotals {
  portions: number;
  habitPortions: number;
  predicted: number;
  avoidedKg: number;
  avoidedCost: number;
  avgConfidence: number;
}

export function summarizeForecasts(forecasts: DishForecast[]): PlanTotals {
  const portions = forecasts.reduce((sum, f) => sum + f.recommended, 0);
  const habitPortions = forecasts.reduce((sum, f) => sum + f.habit, 0);
  const predicted = forecasts.reduce((sum, f) => sum + f.predicted, 0);
  const avoidedKg =
    Math.round(forecasts.reduce((sum, f) => sum + f.avoidedKg, 0) * 10) / 10;
  const avoidedCost = forecasts.reduce((sum, f) => sum + f.avoidedCost, 0);
  const avgConfidence = forecasts.length
    ? Math.round(forecasts.reduce((sum, f) => sum + f.confidence, 0) / forecasts.length)
    : 0;
  return { portions, habitPortions, predicted, avoidedKg, avoidedCost, avgConfidence };
}

export interface IngredientNeed {
  id: string;
  name: string;
  unit: string;
  qty: number;
  cost: number;
  stock: number;
  shortfall: number;
}

export function ingredientNeeds(
  dishes: Dish[],
  portionsByDish: Record<string, number>,
  ingredients: { id: string; name: string; unit: string; unitCost: number; stock: number }[],
): IngredientNeed[] {
  return ingredients
    .map((ingredient) => {
      let qty = 0;
      for (const dish of dishes) {
        const portions = portionsByDish[dish.id] ?? 0;
        for (const line of dish.recipe) {
          if (line.ingredientId === ingredient.id) qty += line.qty * portions;
        }
      }
      const rounded = Math.round(qty * 10) / 10;
      return {
        id: ingredient.id,
        name: ingredient.name,
        unit: ingredient.unit,
        qty: rounded,
        cost: rounded * ingredient.unitCost,
        stock: ingredient.stock,
        shortfall: Math.max(0, Math.round((rounded - ingredient.stock) * 10) / 10),
      };
    })
    .filter((need) => need.qty > 0);
}
