import type { DB, Dish, PrepDecision, Service, Weekday } from "./types";
import { forecastDish, type DishForecast, type ServiceContext } from "./forecast";

export function tonightService(db: DB): Service {
  const service = db.services.find((s) => s.id === db.todayServiceId);
  if (!service) throw new Error("Tonight's service is missing from the demo database.");
  return service;
}

export function serviceContext(service: Service): ServiceContext {
  return {
    date: service.date,
    weekday: service.weekday as Weekday,
    serviceType: service.serviceType,
  };
}

export function tonightForecasts(db: DB): DishForecast[] {
  const service = tonightService(db);
  const ctx = serviceContext(service);
  return db.dishes.map((dish) =>
    forecastDish(dish, service.expectedGuests, ctx, db.services),
  );
}

export function latestDecision(db: DB, dishId: string): PrepDecision | undefined {
  return db.decisions
    .filter((d) => d.dishId === dishId && d.serviceId === db.todayServiceId)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
}

export function plannedPortions(db: DB, forecast: DishForecast): number {
  const decision = latestDecision(db, forecast.dishId);
  if (decision?.action === "approved" && decision.portions) return decision.portions;
  return forecast.recommended;
}

export function approvedPlanTotals(db: DB) {
  const forecasts = tonightForecasts(db);
  const approved = forecasts
    .map((f) => ({ forecast: f, decision: latestDecision(db, f.dishId) }))
    .filter((row) => row.decision?.action === "approved");

  const portions = approved.reduce(
    (sum, row) => sum + (row.decision?.portions ?? row.forecast.recommended),
    0,
  );
  const habitPortions = approved.reduce((sum, row) => sum + row.forecast.habit, 0);
  const avoidedKg =
    Math.round(
      approved.reduce((sum, row) => {
        const portions = row.decision?.portions ?? row.forecast.recommended;
        return sum + Math.max(0, row.forecast.habit - portions) * dishKg(db, row.forecast.dishId);
      }, 0) * 10,
    ) / 10;
  const avoidedCost = approved.reduce((sum, row) => {
    const portions = row.decision?.portions ?? row.forecast.recommended;
    return sum + Math.max(0, row.forecast.habit - portions) * dishCost(db, row.forecast.dishId);
  }, 0);

  return { count: approved.length, total: forecasts.length, portions, habitPortions, avoidedKg, avoidedCost };
}

function dishKg(db: DB, dishId: string): number {
  return db.dishes.find((d) => d.id === dishId)?.kgPerPortion ?? 0;
}

function dishCost(db: DB, dishId: string): number {
  return db.dishes.find((d) => d.id === dishId)?.costPerPortion ?? 0;
}

export function dishById(db: DB, dishId: string): Dish | undefined {
  return db.dishes.find((d) => d.id === dishId);
}
