import type { DB } from "./types";
import { approvedPlanTotals } from "./plans";

export interface WeeklyPoint {
  date: string;
  label: string;
  prepared: number;
  consumed: number;
  surplusKg: number;
}

export interface DishSurplus {
  dishId: string;
  dishName: string;
  kg: number;
}

export interface ScoreComponent {
  key: string;
  label: string;
  weight: number;
  score: number;
  detail: string;
}

export interface ImpactSummary {
  servicesUsed: number;
  preparedKg: number;
  surplusKg: number;
  redistributedKg: number;
  prepAccuracy: number;
  completionRate: number;
  score: number;
  components: ScoreComponent[];
  weekly: WeeklyPoint[];
  surplusByDish: DishSurplus[];
  approved: { count: number; total: number; avoidedKg: number; avoidedCost: number };
  closedRequests: number;
  completedRequests: number;
}

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function label(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return `${d.getUTCDate()} ${SHORT[d.getUTCMonth()]}`;
}

export function impactSummary(db: DB): ImpactSummary {
  const dishMap = new Map(db.dishes.map((dish) => [dish.id, dish]));
  const completedServices = db.services
    .filter((service) => service.status === "completed")
    .sort((a, b) => a.date.localeCompare(b.date));

  const weekly: WeeklyPoint[] = completedServices.slice(-8).map((service) => {
    const prepared = Object.values(service.prepared).reduce((sum, value) => sum + value, 0);
    const consumed = service.consumed
      ? Object.values(service.consumed).reduce((sum, value) => sum + value, 0)
      : 0;
    const surplusKg = db.surplusRecords
      .filter((record) => record.serviceId === service.id)
      .reduce((sum, record) => sum + record.qtyKg, 0);
    return {
      date: service.date,
      label: label(service.date),
      prepared,
      consumed,
      surplusKg: Math.round(surplusKg * 10) / 10,
    };
  });

  let preparedKg = 0;
  let preparedPortions = 0;
  let deviationPortions = 0;
  let expectedRecords = 0;
  let recordedServices = 0;

  for (const service of completedServices) {
    let servicePrepared = 0;
    let serviceConsumed = 0;
    let hasExpectedSurplus = false;

    for (const [dishId, portions] of Object.entries(service.prepared)) {
      const dish = dishMap.get(dishId);
      if (!dish) continue;
      preparedKg += portions * dish.kgPerPortion;
      servicePrepared += portions;

      const consumed = service.consumed?.[dishId] ?? 0;
      serviceConsumed += consumed;
      deviationPortions += Math.abs(portions - consumed);
      if ((portions - consumed) * dish.kgPerPortion >= 12) hasExpectedSurplus = true;
    }

    preparedPortions += servicePrepared;
    if (hasExpectedSurplus) {
      expectedRecords += 1;
      if (db.surplusRecords.some((record) => record.serviceId === service.id)) {
        recordedServices += 1;
      }
    }
  }

  const surplusKg =
    Math.round(db.surplusRecords.reduce((sum, record) => sum + record.qtyKg, 0) * 10) / 10;

  const closed = db.requests.filter((request) =>
    ["completed", "declined", "cancelled"].includes(request.status),
  );
  const completedRequests = db.requests.filter((request) => request.status === "completed");
  const redistributedKg =
    Math.round(completedRequests.reduce((sum, request) => sum + request.qtyKg, 0) * 10) / 10;

  const prepAccuracy = preparedPortions > 0 ? 1 - deviationPortions / preparedPortions : 0;
  const intensity = preparedKg > 0 ? Math.max(0, 1 - surplusKg / preparedKg) : 1;
  const completionRate = closed.length > 0 ? completedRequests.length / closed.length : 1;
  const recordingRate = expectedRecords > 0 ? recordedServices / expectedRecords : 1;

  const components: ScoreComponent[] = [
    {
      key: "accuracy",
      label: "Preparation accuracy",
      weight: 0.35,
      score: Math.round(prepAccuracy * 100),
      detail: `${Math.round(deviationPortions).toLocaleString(
        "en-US",
      )} portions deviated from consumption across ${completedServices.length} services.`,
    },
    {
      key: "surplus",
      label: "Surplus intensity",
      weight: 0.3,
      score: Math.round(intensity * 100),
      detail: `${surplusKg.toFixed(1)} kg surplus against ${Math.round(
        preparedKg,
      )} kg prepared.`,
    },
    {
      key: "completion",
      label: "Redistribution completion",
      weight: 0.2,
      score: Math.round(completionRate * 100),
      detail: `${completedRequests.length} of ${closed.length} closed requests completed.`,
    },
    {
      key: "recording",
      label: "Data recording consistency",
      weight: 0.15,
      score: Math.round(recordingRate * 100),
      detail: `${recordedServices} of ${expectedRecords} services with surplus were logged.`,
    },
  ];

  const score = Math.round(
    components.reduce((sum, component) => sum + component.weight * component.score, 0),
  );

  const dishTotals = new Map<string, DishSurplus>();
  for (const record of db.surplusRecords) {
    const current = dishTotals.get(record.dishId) ?? {
      dishId: record.dishId,
      dishName: record.dishName,
      kg: 0,
    };
    current.kg = Math.round((current.kg + record.qtyKg) * 10) / 10;
    dishTotals.set(record.dishId, current);
  }

  const approved = approvedPlanTotals(db);

  return {
    servicesUsed: completedServices.length,
    preparedKg: Math.round(preparedKg * 10) / 10,
    surplusKg,
    redistributedKg,
    prepAccuracy,
    completionRate,
    score,
    components,
    weekly,
    surplusByDish: [...dishTotals.values()].sort((a, b) => b.kg - a.kg),
    approved: {
      count: approved.count,
      total: approved.total,
      avoidedKg: approved.avoidedKg,
      avoidedCost: approved.avoidedCost,
    },
    closedRequests: closed.length,
    completedRequests: completedRequests.length,
  };
}
