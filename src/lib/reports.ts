import type { DatabaseSync } from "node:sqlite";
import { DEMO_TODAY, addDays, fmtDate, nowIso, weekStartMonday, type MealType } from "./dates";
import { loadRecipes, roundMoney } from "./costing";
import type { ActivityRow, AgentLog, Hotel, Proposal } from "./types";

interface ProdRow {
  date: string;
  meal_type: MealType;
  recipe_id: string;
  produced: number;
  consumed: number;
  discarded: number;
}

export interface DailyReportRow {
  date: string;
  label: string;
  guests: number;
  produced: number;
  consumed: number;
  surplus: number;
  discarded: number;
  usableSurplus: number;
  wastePct: number;
  efficiencyPct: number;
  expenditure: number;
  wasteCost: number;
}

export interface ReportData {
  generatedAt: string;
  from: string;
  to: string;
  daily: DailyReportRow[];
  weeklyWaste: Array<{ weekStart: string; label: string; produced: number; consumed: number; surplus: number; discarded: number; wastePct: number; wasteCost: number; expenditure: number }>;
  monthly: Array<{ month: string; label: string; days: number; produced: number; expenditure: number; budget: number; variance: number; variancePct: number }>;
  ingredientUsage: Array<{ name: string; category: string; unit: string; qty: number; cost: number; sharePct: number }>;
  budgetWeeks: Array<{ weekStart: string; label: string; days: number; budget: number; actual: number; variance: number; variancePct: number }>;
  proposals: Proposal[];
  agentLogs: Array<{ id: string; question: string; tools: string; answer: string; mode: string; created_at: string }>;
  activity: ActivityRow[];
  totals: { produced: number; consumed: number; discarded: number; expenditure: number; budget: number; wastePct: number; efficiencyPct: number };
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function buildReport(db: DatabaseSync, hotel: Hotel, days = 30): ReportData {
  const recipes = loadRecipes(db, hotel.id);
  const to = addDays(DEMO_TODAY, -1);
  const from = addDays(to, -(days - 1));
  const rows = db
    .prepare(
      `SELECT date, meal_type, recipe_id, produced, consumed, discarded
       FROM production WHERE hotel_id = ? AND date >= ? AND date <= ? ORDER BY date ASC`,
    )
    .all(hotel.id, from, to) as unknown as ProdRow[];
  const svcRows = db
    .prepare(
      `SELECT date, SUM(COALESCE(actual_guests, expected_guests)) AS guests
       FROM services WHERE hotel_id = ? AND date >= ? AND date <= ? GROUP BY date`,
    )
    .all(hotel.id, from, to) as unknown as Array<{ date: string; guests: number }>;
  const guestsByDate = new Map(svcRows.map((r) => [r.date, Number(r.guests)]));
  const costOf = (rid: string) => recipes.get(rid)?.costPerPortion ?? 0;

  const daily: DailyReportRow[] = [];
  let cursor = from;
  while (cursor <= to) {
    const dayRows = rows.filter((row) => row.date === cursor);
    const produced = dayRows.reduce((s, r) => s + r.produced, 0);
    const consumed = dayRows.reduce((s, r) => s + r.consumed, 0);
    const discarded = dayRows.reduce((s, r) => s + r.discarded, 0);
    const surplus = Math.max(0, produced - consumed);
    daily.push({
      date: cursor,
      label: fmtDate(cursor),
      guests: guestsByDate.get(cursor) ?? 0,
      produced,
      consumed,
      surplus,
      discarded,
      usableSurplus: Math.max(0, surplus - discarded),
      wastePct: produced > 0 ? Math.round((discarded / produced) * 1000) / 10 : 0,
      efficiencyPct: produced > 0 ? Math.round((consumed / produced) * 1000) / 10 : 0,
      expenditure: roundMoney(dayRows.reduce((s, r) => s + r.produced * costOf(r.recipe_id), 0)),
      wasteCost: roundMoney(dayRows.reduce((s, r) => s + r.discarded * costOf(r.recipe_id), 0)),
    });
    cursor = addDays(cursor, 1);
  }

  // Weekly grouping (Monday start).
  const weekMap = new Map<string, { produced: number; consumed: number; discarded: number; expenditure: number; wasteCost: number; days: number }>();
  for (const row of daily) {
    const week = weekStartMonday(row.date);
    const agg = weekMap.get(week) ?? { produced: 0, consumed: 0, discarded: 0, expenditure: 0, wasteCost: 0, days: 0 };
    agg.produced += row.produced;
    agg.consumed += row.consumed;
    agg.discarded += row.discarded;
    agg.expenditure += row.expenditure;
    agg.wasteCost += row.wasteCost;
    agg.days += 1;
    weekMap.set(week, agg);
  }
  const weeks = [...weekMap.entries()].sort(([a], [b]) => a.localeCompare(b));
  const weeklyWaste = weeks.map(([weekStart, agg]) => ({
    weekStart,
    label: `${fmtDate(weekStart)} – ${fmtDate(addDays(weekStart, 6))}`,
    produced: agg.produced,
    consumed: agg.consumed,
    surplus: Math.max(0, agg.produced - agg.consumed),
    discarded: agg.discarded,
    wastePct: agg.produced > 0 ? Math.round((agg.discarded / agg.produced) * 1000) / 10 : 0,
    wasteCost: roundMoney(agg.wasteCost),
    expenditure: roundMoney(agg.expenditure),
  }));
  const budgetWeeks = weeks.map(([weekStart, agg]) => {
    const budget = roundMoney(hotel.daily_budget * agg.days);
    return {
      weekStart,
      label: weeklyWaste.find((w) => w.weekStart === weekStart)?.label ?? weekStart,
      days: agg.days,
      budget,
      actual: roundMoney(agg.expenditure),
      variance: roundMoney(budget - agg.expenditure),
      variancePct: budget > 0 ? Math.round(((agg.expenditure - budget) / budget) * 1000) / 10 : 0,
    };
  });

  // Monthly grouping.
  const monthMap = new Map<string, { produced: number; expenditure: number; days: number }>();
  for (const row of daily) {
    const month = row.date.slice(0, 7);
    const agg = monthMap.get(month) ?? { produced: 0, expenditure: 0, days: 0 };
    agg.produced += row.produced;
    agg.expenditure += row.expenditure;
    agg.days += 1;
    monthMap.set(month, agg);
  }
  const monthly = [...monthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, agg]) => {
      const budget = roundMoney(hotel.daily_budget * agg.days);
      const expenditure = roundMoney(agg.expenditure);
      return {
        month,
        label: `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`,
        days: agg.days,
        produced: agg.produced,
        expenditure,
        budget,
        variance: roundMoney(budget - expenditure),
        variancePct: budget > 0 ? Math.round(((expenditure - budget) / budget) * 1000) / 10 : 0,
      };
    });

  // Ingredient usage over the window (quantities consumed by production).
  const usage = new Map<string, { name: string; category: string; unit: string; qty: number; cost: number }>();
  for (const row of rows) {
    const recipe = recipes.get(row.recipe_id);
    if (!recipe) continue;
    for (const item of recipe.items) {
      const agg = usage.get(item.ingredientId) ?? { name: item.name, category: item.category, unit: item.unit, qty: 0, cost: 0 };
      agg.qty += item.qty * row.produced;
      agg.cost += item.qty * row.produced * item.unitPrice;
      usage.set(item.ingredientId, agg);
    }
  }
  const usageTotal = [...usage.values()].reduce((s, u) => s + u.cost, 0) || 1;
  const ingredientUsage = [...usage.values()]
    .map((u) => ({
      name: u.name,
      category: u.category,
      unit: u.unit,
      qty: Math.round(u.qty * 100) / 100,
      cost: roundMoney(u.cost),
      sharePct: Math.round((u.cost / usageTotal) * 1000) / 10,
    }))
    .sort((a, b) => b.cost - a.cost);

  const proposals = db.prepare("SELECT * FROM proposals WHERE hotel_id = ? ORDER BY created_at DESC").all(hotel.id) as unknown as Proposal[];
  const agentLogs = db
    .prepare("SELECT id, question, tools, answer, mode, created_at FROM agent_logs WHERE hotel_id = ? ORDER BY created_at DESC LIMIT 50")
    .all(hotel.id) as unknown as ReportData["agentLogs"];
  const activity = db.prepare("SELECT * FROM activity WHERE hotel_id = ? ORDER BY at DESC LIMIT 40").all(hotel.id) as unknown as ActivityRow[];

  const totalProduced = daily.reduce((s, d) => s + d.produced, 0);
  const totalConsumed = daily.reduce((s, d) => s + d.consumed, 0);
  const totalDiscarded = daily.reduce((s, d) => s + d.discarded, 0);
  const totalExpenditure = roundMoney(daily.reduce((s, d) => s + d.expenditure, 0));
  const totalBudget = roundMoney(hotel.daily_budget * daily.length);

  return {
    generatedAt: nowIso(),
    from,
    to,
    daily,
    weeklyWaste,
    monthly,
    ingredientUsage,
    budgetWeeks,
    proposals,
    agentLogs,
    activity,
    totals: {
      produced: totalProduced,
      consumed: totalConsumed,
      discarded: totalDiscarded,
      expenditure: totalExpenditure,
      budget: totalBudget,
      wastePct: totalProduced > 0 ? Math.round((totalDiscarded / totalProduced) * 1000) / 10 : 0,
      efficiencyPct: totalProduced > 0 ? Math.round((totalConsumed / totalProduced) * 1000) / 10 : 0,
    },
  };
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export type CsvReportType = "daily" | "waste" | "usage" | "budget" | "proposals" | "agent";

export function reportToCsv(report: ReportData, type: CsvReportType): { filename: string; csv: string } | null {
  switch (type) {
    case "daily":
      return {
        filename: `foodwise-daily-performance-${report.from}-to-${report.to}.csv`,
        csv: toCsv(
          ["Date", "Guests", "Produced portions", "Consumed portions", "Surplus portions", "Discarded portions", "Usable surplus", "Waste %", "Efficiency %", "Expenditure AED", "Waste cost AED"],
          report.daily.map((d) => [d.date, d.guests, d.produced, d.consumed, d.surplus, d.discarded, d.usableSurplus, d.wastePct, d.efficiencyPct, d.expenditure, d.wasteCost]),
        ),
      };
    case "waste":
      return {
        filename: `foodwise-weekly-waste-${report.from}-to-${report.to}.csv`,
        csv: toCsv(
          ["Week start", "Week", "Produced", "Consumed", "Surplus", "Discarded", "Waste %", "Waste cost AED", "Expenditure AED"],
          report.weeklyWaste.map((w) => [w.weekStart, w.label, w.produced, w.consumed, w.surplus, w.discarded, w.wastePct, w.wasteCost, w.expenditure]),
        ),
      };
    case "usage":
      return {
        filename: `foodwise-ingredient-usage-${report.from}-to-${report.to}.csv`,
        csv: toCsv(
          ["Ingredient", "Category", "Unit", "Quantity used", "Cost AED", "Share %"],
          report.ingredientUsage.map((u) => [u.name, u.category, u.unit, u.qty, u.cost, u.sharePct]),
        ),
      };
    case "budget":
      return {
        filename: `foodwise-budget-performance-${report.from}-to-${report.to}.csv`,
        csv: toCsv(
          ["Week start", "Week", "Days", "Budget AED", "Actual expenditure AED", "Variance AED", "Variance %"],
          report.budgetWeeks.map((w) => [w.weekStart, w.label, w.days, w.budget, w.actual, w.variance, w.variancePct]),
        ),
      };
    case "proposals":
      return {
        filename: `foodwise-recommendation-history-${report.to}.csv`,
        csv: toCsv(
          ["Created", "Kind", "Title", "Status", "Original cost", "Optimized cost", "Savings", "Decided by", "Decided at", "Decision note"],
          report.proposals.map((p) => [p.created_at, p.kind, p.title, p.status, p.original_cost ?? "", p.optimized_cost ?? "", p.savings ?? "", p.decided_by ?? "", p.decided_at ?? "", p.decision_note ?? ""]),
        ),
      };
    case "agent":
      return {
        filename: `foodwise-ai-recommendation-log-${report.to}.csv`,
        csv: toCsv(
          ["Asked at", "Mode", "Question", "Tools used", "Answer"],
          report.agentLogs.map((log) => [log.created_at, log.mode, log.question, log.tools, log.answer]),
        ),
      };
    default:
      return null;
  }
}

export type { AgentLog };
