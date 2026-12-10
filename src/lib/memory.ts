import type { DB, Weekday } from "./types";
import { weekdayOf } from "./format";
import { todayISO } from "./clock";

export interface WasteEvidence {
  recordId: string;
  serviceId: string;
  date: string;
  weekday: Weekday;
  guests: number;
  prepared: number;
  consumed: number;
  excessKg: number;
}

export interface WastePattern {
  dishId: string;
  dishName: string;
  weekday: Weekday;
  streak: number;
  totalKg: number;
  lastDate: string;
  isTonight: boolean;
  confidence: number;
  evidence: WasteEvidence[];
}

function daysBetween(a: string, b: string): number {
  const da = new Date(`${a}T12:00:00Z`).getTime();
  const db = new Date(`${b}T12:00:00Z`).getTime();
  return Math.round(Math.abs(da - db) / 86400000);
}

export function detectWastePatterns(db: DB, todayWeekday: Weekday): WastePattern[] {
  const services = new Map(db.services.map((s) => [s.id, s]));
  const patterns: WastePattern[] = [];

  const byDish = new Map<string, typeof db.surplusRecords>();
  for (const record of db.surplusRecords) {
    const list = byDish.get(record.dishId) ?? [];
    list.push(record);
    byDish.set(record.dishId, list);
  }

  for (const [dishId, records] of byDish) {
    const dishName = records[0]?.dishName ?? dishId;
    const byWeekday = new Map<Weekday, typeof db.surplusRecords>();
    for (const record of records) {
      const service = services.get(record.serviceId);
      if (!service) continue;
      const list = byWeekday.get(service.weekday as Weekday) ?? [];
      list.push(record);
      byWeekday.set(service.weekday as Weekday, list);
    }

    for (const [weekday, list] of byWeekday) {
      const sorted = list
        .map((record) => ({ record, service: services.get(record.serviceId)! }))
        .sort((a, b) => b.service.date.localeCompare(a.service.date));
      if (sorted.length < 3) continue;

      let streak = 1;
      for (let i = 1; i < sorted.length; i += 1) {
        if (daysBetween(sorted[i - 1].service.date, sorted[i].service.date) === 7) {
          streak += 1;
        } else {
          break;
        }
      }
      if (streak < 3) continue;

      const evidence: WasteEvidence[] = sorted.slice(0, streak).map(({ record, service }) => {
        const prepared = service.prepared[dishId] ?? 0;
        const consumed = service.consumed?.[dishId] ?? 0;
        return {
          recordId: record.id,
          serviceId: service.id,
          date: service.date,
          weekday: service.weekday as Weekday,
          guests: service.actualGuests ?? service.expectedGuests,
          prepared,
          consumed,
          excessKg: record.qtyKg,
        };
      });

      patterns.push({
        dishId,
        dishName,
        weekday,
        streak,
        totalKg: Math.round(evidence.reduce((sum, e) => sum + e.excessKg, 0) * 10) / 10,
        lastDate: evidence[0].date,
        isTonight: weekday === todayWeekday,
        confidence: Math.min(96, 78 + streak * 4),
        evidence,
      });
    }
  }

  return patterns.sort((a, b) => {
    if (a.isTonight !== b.isTonight) return a.isTonight ? -1 : 1;
    if (b.streak !== a.streak) return b.streak - a.streak;
    return b.totalKg - a.totalKg;
  });
}

export interface SurplusLeader {
  dishId: string;
  dishName: string;
  totalKg: number;
  services: number;
}

export function surplusLeaders(db: DB): SurplusLeader[] {
  const map = new Map<string, SurplusLeader>();
  for (const record of db.surplusRecords) {
    const current = map.get(record.dishId) ?? {
      dishId: record.dishId,
      dishName: record.dishName,
      totalKg: 0,
      services: 0,
    };
    current.totalKg = Math.round((current.totalKg + record.qtyKg) * 10) / 10;
    current.services += 1;
    map.set(record.dishId, current);
  }
  return [...map.values()].sort((a, b) => b.totalKg - a.totalKg);
}

export function patternFor(db: DB, dishId: string): WastePattern | undefined {
  return detectWastePatterns(db, weekdayOf(todayISO())).find((p) => p.dishId === dishId);
}
