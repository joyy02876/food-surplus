import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { DEMO_TODAY, MEALS, addDays, fmtDate, fmtLongDate, isIsoDate, nowIso, parseMeal, weekdayName, type MealType } from "./dates";
import { loadRecipes, roundMoney } from "./costing";
import { forecastService, type ServiceForecast } from "./forecast";
import { getOverview, weeklyBudgetStatus } from "./overview";
import { analyzeInventory, type InventoryAnalysis } from "./inventory";
import { analyzeWaste, type WasteSummary } from "./waste";
import { optimizeMenuBudget, type OptimizerResult } from "./optimizer";
import { generateRecommendations, type Recommendation } from "./recommendations";
import { buildReport } from "./reports";
import { createOptimizerProposal, createProcurementProposal } from "./proposals";
import { confidenceLabel } from "./status";
import type { Hotel, Proposal, ProposalChange } from "./types";

export type ToolName =
  | "get_hotel_overview"
  | "forecast_meal_demand"
  | "calculate_food_surplus"
  | "analyze_inventory"
  | "calculate_meal_cost"
  | "optimize_menu_budget"
  | "generate_recommendations"
  | "get_historical_performance";

export interface ToolCall {
  name: ToolName;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
}

export interface AgentResponse {
  mode: "fallback" | "live-ai";
  answer: string;
  tools: ToolCall[];
  needsClarification: boolean;
  caveat?: string;
  proposalId?: string;
}

interface ToolOutcome {
  ok: boolean;
  result: unknown;
  summary: string;
  error?: string;
}

export interface MealCostResult {
  date: string;
  mealType: MealType;
  guests: number;
  source: "saved_plan" | "forecast";
  totalCost: number;
  costPerGuest: number;
  lines: Array<{ recipeId: string; recipeName: string; course: string; portions: number; costPerPortion: number; cost: number }>;
  ingredients: Array<{ name: string; unit: string; qty: number; cost: number }>;
}

export interface HistoricalPerformance {
  current: { from: string; to: string; produced: number; consumed: number; discarded: number; wastePct: number; efficiencyPct: number; expenditure: number; wasteCost: number };
  previous: { from: string; to: string; produced: number; consumed: number; discarded: number; wastePct: number; efficiencyPct: number; expenditure: number; wasteCost: number };
  delta: { efficiencyPts: number; wastePts: number; expenditurePct: number; expenditure: number };
  byMeal: Array<{ mealType: MealType; produced: number; consumed: number; efficiencyPct: number; wastePct: number }>;
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function mealCost(db: DatabaseSync, hotel: Hotel, date: string, mealType: MealType, guestsInput?: number | null): MealCostResult {
  const recipes = loadRecipes(db, hotel.id);
  const planRows = db
    .prepare("SELECT recipe_id, portions, guests FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .all(hotel.id, date, mealType) as unknown as Array<{ recipe_id: string; portions: number; guests: number }>;
  const serviceRow = db
    .prepare("SELECT expected_guests FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .get(hotel.id, date, mealType) as { expected_guests: number } | undefined;

  let source: MealCostResult["source"];
  let lines: MealCostResult["lines"];
  let guests: number;

  if (planRows.length > 0) {
    source = "saved_plan";
    const planGuests = Math.max(1, planRows[0].guests);
    guests = guestsInput && guestsInput > 0 ? Math.round(guestsInput) : planGuests;
    const scale = guests / planGuests;
    lines = planRows
      .map((row) => {
        const recipe = recipes.get(row.recipe_id);
        if (!recipe) return null;
        const portions = Math.max(0, Math.round((row.portions * scale) / 5) * 5);
        return {
          recipeId: recipe.id,
          recipeName: recipe.name,
          course: recipe.course,
          portions,
          costPerPortion: recipe.costPerPortion,
          cost: roundMoney(portions * recipe.costPerPortion),
        };
      })
      .filter((line): line is NonNullable<typeof line> => line !== null);
  } else {
    source = "forecast";
    const forecast = forecastService(db, hotel, date, mealType, { expectedGuests: guestsInput && guestsInput > 0 ? guestsInput : undefined });
    guests = forecast.expectedGuests;
    lines = forecast.recipes
      .filter((r) => r.observations > 0 && r.recommendedProduction > 0)
      .map((r) => ({
        recipeId: r.recipeId,
        recipeName: r.name,
        course: r.course,
        portions: r.recommendedProduction,
        costPerPortion: r.costPerPortion,
        cost: r.recommendedCost,
      }));
  }

  const totalCost = roundMoney(lines.reduce((sum, line) => sum + line.cost, 0));
  const ingredientMap = new Map<string, { name: string; unit: string; qty: number; cost: number }>();
  for (const line of lines) {
    const recipe = recipes.get(line.recipeId);
    if (!recipe) continue;
    for (const item of recipe.items) {
      const agg = ingredientMap.get(item.ingredientId) ?? { name: item.name, unit: item.unit, qty: 0, cost: 0 };
      agg.qty += item.qty * line.portions;
      agg.cost += item.cost * line.portions;
      ingredientMap.set(item.ingredientId, agg);
    }
  }
  return {
    date,
    mealType,
    guests,
    source,
    totalCost,
    costPerGuest: guests > 0 ? roundMoney(totalCost / guests) : 0,
    lines,
    ingredients: [...ingredientMap.values()]
      .map((item) => ({ ...item, qty: Math.round(item.qty * 100) / 100, cost: roundMoney(item.cost) }))
      .sort((a, b) => b.cost - a.cost)
      .slice(0, 10),
  };
}

function historicalPerformance(db: DatabaseSync, hotel: Hotel, days: number): HistoricalPerformance {
  const report = buildReport(db, hotel, days * 2);
  const cur = report.daily.slice(-days);
  const prev = report.daily.slice(0, Math.max(0, report.daily.length - days));
  const summarize = (rows: typeof report.daily) => {
    const produced = rows.reduce((s, r) => s + r.produced, 0);
    const consumed = rows.reduce((s, r) => s + r.consumed, 0);
    const discarded = rows.reduce((s, r) => s + r.discarded, 0);
    return {
      from: rows[0]?.date ?? DEMO_TODAY,
      to: rows[rows.length - 1]?.date ?? DEMO_TODAY,
      produced,
      consumed,
      discarded,
      wastePct: produced > 0 ? Math.round((discarded / produced) * 1000) / 10 : 0,
      efficiencyPct: produced > 0 ? Math.round((consumed / produced) * 1000) / 10 : 0,
      expenditure: roundMoney(rows.reduce((s, r) => s + r.expenditure, 0)),
      wasteCost: roundMoney(rows.reduce((s, r) => s + r.wasteCost, 0)),
    };
  };
  const current = summarize(cur);
  const previous = summarize(prev.length > 0 ? prev : cur);
  const byMeal = MEALS.map((mealType) => {
    const rows = db
      .prepare(
        `SELECT COALESCE(SUM(produced),0) AS produced, COALESCE(SUM(consumed),0) AS consumed, COALESCE(SUM(discarded),0) AS discarded
         FROM production WHERE hotel_id = ? AND meal_type = ? AND date >= ? AND date <= ?`,
      )
      .get(hotel.id, mealType, current.from, current.to) as { produced: number; consumed: number; discarded: number };
    return {
      mealType,
      produced: rows.produced,
      consumed: rows.consumed,
      efficiencyPct: rows.produced > 0 ? Math.round((rows.consumed / rows.produced) * 1000) / 10 : 0,
      wastePct: rows.produced > 0 ? Math.round((rows.discarded / rows.produced) * 1000) / 10 : 0,
    };
  });
  return {
    current,
    previous,
    delta: {
      efficiencyPts: Math.round((current.efficiencyPct - previous.efficiencyPct) * 10) / 10,
      wastePts: Math.round((current.wastePct - previous.wastePct) * 10) / 10,
      expenditurePct: previous.expenditure > 0 ? Math.round(((current.expenditure - previous.expenditure) / previous.expenditure) * 1000) / 10 : 0,
      expenditure: roundMoney(current.expenditure - previous.expenditure),
    },
    byMeal,
  };
}

/** All tool execution is hotel-scoped: the tenant comes from the authenticated session, never from tool args. */
export function executeTool(db: DatabaseSync, hotel: Hotel, name: ToolName, args: Record<string, unknown>): ToolOutcome {
  try {
    switch (name) {
      case "get_hotel_overview": {
        const overview = getOverview(db, hotel);
        return {
          ok: true,
          result: { hotel: { name: hotel.name, city: hotel.city, rooms: hotel.rooms }, today: overview.today, totals: overview.totals, meals: overview.meals, alerts: overview.alerts, recommendations: overview.recommendations, openProposals: overview.openProposals },
          summary: `Overview for ${hotel.name} on ${overview.today}: ${overview.totals.expectedGuests} guests expected, ${overview.totals.plannedPortions} planned portions costing AED ${overview.totals.plannedCost.toFixed(2)} vs daily budget AED ${overview.totals.budget.toFixed(2)}.`,
        };
      }
      case "forecast_meal_demand": {
        const date = typeof args.date === "string" && isIsoDate(args.date) ? args.date : null;
        const mealType = parseMeal(args.mealType);
        if (!date) return { ok: false, result: null, summary: "Invalid date", error: "date must be YYYY-MM-DD" };
        if (!mealType) return { ok: false, result: null, summary: "Invalid meal", error: "mealType must be Breakfast, Lunch or Dinner" };
        let expectedGuests: number | undefined;
        if (args.expectedGuests !== undefined && args.expectedGuests !== null && args.expectedGuests !== "") {
          const g = toNumber(args.expectedGuests);
          if (g === null || g <= 0 || g > 100000) return { ok: false, result: null, summary: "Invalid guest count", error: "expectedGuests must be a positive number" };
          expectedGuests = Math.round(g);
        }
        const forecast: ServiceForecast = forecastService(db, hotel, date, mealType, { expectedGuests });
        return {
          ok: true,
          result: forecast,
          summary: forecast.insufficientData
            ? `Insufficient history for ${mealType} on ${date}`
            : `${mealType} ${date}: ${forecast.expectedGuests} guests → forecast ${forecast.forecastConsumption.toFixed(1)} consumed, recommend ${forecast.recommendedProduction} portions (+${forecast.bufferPct * 100}% buffer), ~${forecast.expectedSurplus.toFixed(1)} surplus, confidence ${forecast.confidence}%.`,
        };
      }
      case "calculate_food_surplus": {
        const rawDays = toNumber(args.days);
        const days = rawDays === null ? 7 : Math.min(30, Math.max(1, Math.round(rawDays)));
        const waste: WasteSummary = analyzeWaste(db, hotel, days);
        return {
          ok: true,
          result: waste,
          summary: `${fmtDate(waste.fromDate)}–${fmtDate(waste.toDate)}: produced ${waste.totals.produced}, consumed ${waste.totals.consumed}, surplus ${waste.totals.surplus} (${waste.totals.surplusPct}%), discarded ${waste.totals.discarded} (${waste.totals.wastePct}% of production, AED ${waste.totals.discardCost.toFixed(2)}), preventable AED ${waste.preventable.cost.toFixed(2)}.`,
        };
      }
      case "analyze_inventory": {
        if (args.date !== undefined && args.date !== "" && (typeof args.date !== "string" || !isIsoDate(args.date))) {
          return { ok: false, result: null, summary: "Invalid date", error: "date must be YYYY-MM-DD" };
        }
        const inventory: InventoryAnalysis = analyzeInventory(db, hotel, typeof args.date === "string" ? { date: args.date } : {});
        return {
          ok: true,
          result: inventory,
          summary: `${inventory.counts.total} ingredients: ${inventory.expiring.length} expiring ≤3d (AED ${inventory.expiringValueAtRisk.toFixed(2)} at risk), ${inventory.procurement.length} purchase lines totalling AED ${inventory.totalProcurementCost.toFixed(2)}.`,
        };
      }
      case "calculate_meal_cost": {
        const date = typeof args.date === "string" && isIsoDate(args.date) ? args.date : null;
        const mealType = parseMeal(args.mealType);
        if (!date) return { ok: false, result: null, summary: "Invalid date", error: "date must be YYYY-MM-DD" };
        if (!mealType) return { ok: false, result: null, summary: "Invalid meal", error: "mealType must be Breakfast, Lunch or Dinner" };
        let guests: number | null = null;
        if (args.guests !== undefined && args.guests !== null && args.guests !== "") {
          guests = toNumber(args.guests);
          if (guests === null || guests <= 0) return { ok: false, result: null, summary: "Invalid guests", error: "guests must be a positive number" };
        }
        const cost = mealCost(db, hotel, date, mealType, guests);
        return {
          ok: true,
          result: cost,
          summary: `${mealType} ${date} (${cost.guests} guests, ${cost.source}): AED ${cost.totalCost.toFixed(2)} total, AED ${cost.costPerGuest.toFixed(2)} per guest.`,
        };
      }
      case "optimize_menu_budget": {
        const date = typeof args.date === "string" && isIsoDate(args.date) ? args.date : null;
        const mealType = parseMeal(args.mealType);
        const guests = toNumber(args.guests);
        const budget = toNumber(args.budget);
        if (!date) return { ok: false, result: null, summary: "Invalid date", error: "date must be YYYY-MM-DD" };
        if (!mealType) return { ok: false, result: null, summary: "Invalid meal", error: "mealType must be Breakfast, Lunch or Dinner" };
        if (guests === null || guests <= 0 || guests > 100000) return { ok: false, result: null, summary: "Invalid guests", error: "guests must be a positive number" };
        if (budget === null || budget <= 0) return { ok: false, result: null, summary: "Invalid budget", error: "budget must be a positive number" };
        const opt: OptimizerResult = optimizeMenuBudget(db, hotel, { date, mealType, guests: Math.round(guests), budget: roundMoney(budget) });
        return {
          ok: true,
          result: opt,
          summary: `${mealType} ${date} for ${opt.guests} guests, budget AED ${opt.budget.toFixed(2)}: original AED ${opt.originalCost.toFixed(2)} → optimized AED ${opt.optimizedCost.toFixed(2)} (saves AED ${opt.savings.toFixed(2)}), ${opt.changes.length} change(s), ${opt.meetsBudget ? "meets budget" : `still AED ${opt.remainingOver.toFixed(2)} over (floors kept)`}.`,
        };
      }
      case "generate_recommendations": {
        const recs: Recommendation[] = generateRecommendations(db, hotel);
        return {
          ok: true,
          result: recs,
          summary: `${recs.length} recommendations; top: ${recs[0]?.title ?? "none"}.`,
        };
      }
      case "get_historical_performance": {
        const rawDays = toNumber(args.days);
        const days = rawDays === null ? 7 : Math.min(30, Math.max(1, Math.round(rawDays)));
        const perf = historicalPerformance(db, hotel, days);
        return {
          ok: true,
          result: perf,
          summary: `Last ${days} days (${fmtDate(perf.current.from)}–${fmtDate(perf.current.to)}) vs previous ${days}: efficiency ${perf.current.efficiencyPct}% (${perf.delta.efficiencyPts >= 0 ? "+" : ""}${perf.delta.efficiencyPts} pts), waste ${perf.current.wastePct}% (${perf.delta.wastePts >= 0 ? "+" : ""}${perf.delta.wastePts} pts), expenditure AED ${perf.current.expenditure.toFixed(2)} (${perf.delta.expenditurePct >= 0 ? "+" : ""}${perf.delta.expenditurePct}%).`,
        };
      }
      default:
        return { ok: false, result: null, summary: "Unknown tool", error: `Unknown tool: ${String(name)}` };
    }
  } catch (error) {
    return { ok: false, result: null, summary: "Tool execution failed", error: error instanceof Error ? error.message : "Tool execution failed" };
  }
}

const TOOL_SCHEMAS = [
  {
    type: "function",
    function: {
      name: "get_hotel_overview",
      description: "Today's operational overview for the signed-in user's hotel: expected guests, planned portions and cost, daily budget, forecasts, waste estimate, alerts and top recommendations.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "forecast_meal_demand",
      description: "Weighted historical demand forecast and recommended production for one meal service on a date. Returns per-recipe recommendations, confidence, historical comparison and reasons.",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "Service date YYYY-MM-DD" },
          mealType: { type: "string", enum: ["Breakfast", "Lunch", "Dinner"] },
          expectedGuests: { type: "number", description: "Optional expected guest count; omit to use historical same-weekday estimate" },
        },
        required: ["date", "mealType"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate_food_surplus",
      description: "Food surplus and waste analysis for the most recent closed day(s): production, consumption, surplus, discarded, waste %, financial impact, top waste dishes, category breakdown, patterns and preventable waste.",
      parameters: { type: "object", properties: { days: { type: "number", description: "1–30 most recent closed days (default 7; use 1 for yesterday)" } }, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "analyze_inventory",
      description: "Ingredient inventory analysis: requirements vs usable stock for the saved plan, shortages, purchase list with costs and suppliers, expiring stock and low-stock alerts. Never recommends buying stock that is already sufficient.",
      parameters: { type: "object", properties: { date: { type: "string", description: "Optional single date YYYY-MM-DD; omit for the next 4 days" } }, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate_meal_cost",
      description: "Real estimated food cost of one meal service using current ingredient prices and the saved plan (or forecast if no plan exists). Returns total, per-guest cost, per-recipe lines and top ingredients.",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string" },
          mealType: { type: "string", enum: ["Breakfast", "Lunch", "Dinner"] },
          guests: { type: "number" },
        },
        required: ["date", "mealType"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "optimize_menu_budget",
      description: "Budget-aware menu optimization: recomputes the meal cost for a guest count and, if over budget, right-sizes overestimated production, substitutes expensive dishes with cheaper same-course recipes and trims optional extras while never breaching minimum service floors. Produces a draft proposal that requires human approval.",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string" },
          mealType: { type: "string", enum: ["Breakfast", "Lunch", "Dinner"] },
          guests: { type: "number" },
          budget: { type: "number", description: "Target food budget in AED" },
        },
        required: ["date", "mealType", "guests", "budget"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_recommendations",
      description: "Rule-based operational recommendations grounded in the hotel's waste, budget, forecast and inventory data.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "get_historical_performance",
      description: "Food efficiency, waste %, expenditure and per-meal performance for the last N days compared with the previous N days.",
      parameters: { type: "object", properties: { days: { type: "number", description: "Window length, default 7, max 30" } }, additionalProperties: false },
    },
  },
];

// ---------- Deterministic fallback planner ----------

const HAS = (q: string, pattern: RegExp) => pattern.test(q);

function extractMeal(q: string): MealType | null {
  const match = q.match(/\b(breakfast|lunch|dinner)\b/);
  return match ? parseMeal(match[1]) : null;
}

function extractGuests(q: string): number | null {
  const match = q.match(/\b(\d[\d,]*)\s*(?:guests?|people|pax|diners?|persons?|covers?)\b/);
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

function extractBudget(q: string): number | null {
  const patterns = [
    /\b(?:aed|eur|usd|€|\$)\s*(\d[\d,]*(?:\.\d+)?)/,
    /\b(\d[\d,]*(?:\.\d+)?)\s*(?:aed|eur|usd|€|\$|dirhams?)\b/,
    /\bbudget\s*(?:of|is|:)?\s*(\d[\d,]*(?:\.\d+)?)/,
    /\b(\d[\d,]*(?:\.\d+)?)\s+budget\b/,
  ];
  for (const pattern of patterns) {
    const match = q.match(pattern);
    if (match) {
      const value = Number(match[1].replace(/,/g, ""));
      if (Number.isFinite(value) && value > 0) return value;
    }
  }
  return null;
}

const WEEKDAY_WORDS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function extractDate(q: string): { date: string | null; explicit: boolean } {
  const iso = q.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso && isIsoDate(iso[1])) return { date: iso[1], explicit: true };
  if (HAS(q, /\bday after tomorrow\b/)) return { date: addDays(DEMO_TODAY, 2), explicit: true };
  if (HAS(q, /\btomorrow\b/)) return { date: addDays(DEMO_TODAY, 1), explicit: true };
  if (HAS(q, /\byesterday\b/)) return { date: addDays(DEMO_TODAY, -1), explicit: true };
  if (HAS(q, /\btoday\b/)) return { date: DEMO_TODAY, explicit: true };
  for (let i = 0; i < WEEKDAY_WORDS.length; i += 1) {
    if (new RegExp(`\\b${WEEKDAY_WORDS[i]}\\b`).test(q)) {
      const todayDow = new Date(`${DEMO_TODAY}T12:00:00Z`).getUTCDay();
      const delta = (i - todayDow + 7) % 7 || 7;
      return { date: addDays(DEMO_TODAY, delta), explicit: true };
    }
  }
  return { date: null, explicit: false };
}

function deterministicAnswer(db: DatabaseSync, hotel: Hotel, question: string, fallbackReason: string): AgentResponse {
  const q = question.toLowerCase().trim();
  const tools: ToolCall[] = [];
  const caveat =
    fallbackReason === "not configured"
      ? "Fallback mode: no live AI key is configured on the server, so this answer was produced by the deterministic tool engine using the same 8 server-side tools — not by a language model."
      : "Fallback mode: the live AI service was unavailable, so this answer was produced by the deterministic tool engine using the same 8 server-side tools.";
  const run = (name: ToolName, args: Record<string, unknown> = {}): ToolOutcome => {
    const outcome = executeTool(db, hotel, name, args);
    tools.push({ name, args, ok: outcome.ok, summary: outcome.summary });
    return outcome;
  };
  const reply = (answer: string, extra: Partial<AgentResponse> = {}): AgentResponse => ({
    mode: "fallback",
    answer,
    tools,
    needsClarification: false,
    caveat,
    ...extra,
  });

  if (q.length === 0) {
    return reply("Please type a question about your hotel's food operations — for example, “How much food should we prepare for tomorrow's breakfast?”", { needsClarification: true });
  }

  if (HAS(q, /^(hi|hello|hey|help|what can you do|what do you do)\b/) || q === "?") {
    return reply(
      `I'm the FoodWise assistant for ${hotel.name}. I answer by running server-side tools against this hotel's own data — I never invent prices, stock, guest counts or savings. You can ask me things like:\n- “How much food should we prepare for tomorrow's breakfast?”\n- “Why did we waste so much food yesterday?”\n- “Which meals consistently generate the highest surplus?”\n- “What ingredients will expire soon?”\n- “Are we exceeding our weekly budget?”\n- “Can you optimize tomorrow's breakfast for 180 guests with a €250 budget?”\n- “Which ingredient should we purchase first?”\n- “Compare our food efficiency this week with last week.”`,
      { needsClarification: true },
    );
  }

  // ---- Budget-aware menu optimization ----
  if (HAS(q, /\b(optimi[sz]e|cheaper|cheapest|reduce (the )?cost|lower (the )?cost|fit .*budget|within .*budget|cut .*cost|budget[- ]aware)\b/) || (HAS(q, /\bbudget\b/) && HAS(q, /\b(menu|breakfast|lunch|dinner|meal)\b/) && HAS(q, /\b(make|plan|rework|adjust|reduce|cut|fit)\b/))) {
    const meal = extractMeal(q);
    const guests = extractGuests(q);
    const budget = extractBudget(q);
    const dateInfo = extractDate(q);
    const missing: string[] = [];
    if (!meal) missing.push("which meal (Breakfast, Lunch or Dinner)");
    if (guests === null) missing.push("the expected number of guests");
    if (budget === null) missing.push("the target food budget in AED");
    if (missing.length > 0 || !meal || guests === null || budget === null) {
      return reply(
        `I can optimize a menu against a budget, but before running any numbers I need you to tell me ${missing.join(", and ")}. I won't guess guest counts or budgets. For example: “Optimize tomorrow's breakfast for 180 guests with a AED 250 budget.”`,
        { needsClarification: true },
      );
    }
    const mealChoice: MealType = meal;
    const guestCount = guests as number;
    const budgetAed = budget as number;
    const date = dateInfo.date ?? addDays(DEMO_TODAY, 1);
    const outcome = run("optimize_menu_budget", { date, mealType: mealChoice, guests: guestCount, budget: budgetAed });
    if (!outcome.ok) return reply(`I couldn't run the optimization: ${outcome.error}`, { needsClarification: true });
    const opt = outcome.result as OptimizerResult;
    const currencyNote = /€|\$|\beur\b|\busd\b/.test(q) ? " (Amount treated as AED — the demo hotel operates in AED.)" : "";
    const assumptions = dateInfo.explicit ? "" : ` I assumed tomorrow (${fmtDate(date)}) since you didn't name a day.`;
    if (opt.alreadyWithinBudget) {
      return reply(
        `The saved ${meal.toLowerCase()} plan for ${fmtDate(date)} at ${guestCount} guests costs AED ${opt.originalCost.toFixed(2)}, which is already within the AED ${budgetAed.toFixed(2)} budget (AED ${opt.budgetDifference.toFixed(2)} of headroom). No menu changes are needed, so I did not create a proposal.${currencyNote}${assumptions}`,
      );
    }
    let proposal: Proposal | null = null;
    if (opt.changes.length > 0) {
      proposal = createOptimizerProposal(db, hotel, opt, { note: "Drafted by the AI assistant (deterministic tool engine)." });
    }
    const changeLines = opt.changes
      .map((c: ProposalChange) => `- ${c.recipeName}: ${c.fromPortions} → ${c.toPortions} portions — ${c.reason}`)
      .join("\n");
    const answer = [
      `For ${fmtDate(date)} ${meal.toLowerCase()} with ${guestCount} guests, the ${opt.baselineSource === "saved_plan" ? "saved plan (scaled to your guest count)" : "forecast-based menu"} costs AED ${opt.originalCost.toFixed(2)} — AED ${opt.overBy.toFixed(2)} over the AED ${budgetAed.toFixed(2)} budget.${currencyNote}${assumptions}`,
      "",
      `After optimization the menu costs AED ${opt.optimizedCost.toFixed(2)} (saves AED ${opt.savings.toFixed(2)}), ${opt.meetsBudget ? `meeting the budget with AED ${(budgetAed - opt.optimizedCost).toFixed(2)} of headroom` : `still AED ${opt.remainingOver.toFixed(2)} over budget because minimum service portions were not cut`}.`,
      "",
      "Proposed changes:",
      changeLines || "- (none)",
      "",
      opt.notes.slice(-1)[0] ?? "",
      proposal
        ? `\nI created proposal “${proposal.title}” (status: pending) for you. Nothing has been applied to the saved plan — approve, edit or reject it in the AI Assistant page or proposals panel, and the plan updates only after an authorised manager approves it.`
        : "\nNo changes were possible within the service floors.",
    ].join("\n");
    return reply(answer, proposal ? { proposalId: proposal.id } : {});
  }

  // ---- Demand forecast ----
  if (HAS(q, /\b(how much|how many|prepare|prep|produce|production|forecast|predict|demand|portions?)\b/) && !HAS(q, /\b(cost|budget|waste|surplus|expir|stock)\b/)) {
    const meal = extractMeal(q);
    const dateInfo = extractDate(q);
    if (!meal) {
      return reply(
        `Happy to forecast demand — which meal do you mean: Breakfast, Lunch or Dinner?${dateInfo.date ? ` And I'll use ${fmtDate(dateInfo.date)}.` : " If you don't name a day I'll use tomorrow."} Mentioning the meal lets me pick the right historical services; I won't guess it.`,
        { needsClarification: true },
      );
    }
    const date = dateInfo.date ?? addDays(DEMO_TODAY, 1);
    const guests = extractGuests(q);
    const outcome = run("forecast_meal_demand", { date, mealType: meal, ...(guests ? { expectedGuests: guests } : {}) });
    if (!outcome.ok) return reply(`I couldn't run the forecast: ${outcome.error}`, { needsClarification: true });
    const f = outcome.result as ServiceForecast;
    if (f.insufficientData) {
      return reply(`I can't give a reliable production figure for ${meal.toLowerCase()} on ${fmtLongDate(date)}: ${f.warnings.join(" ")}`);
    }
    const costOutcome = run("calculate_meal_cost", { date, mealType: meal, guests: f.expectedGuests });
    const cost = costOutcome.ok ? (costOutcome.result as MealCostResult) : null;
    const label = confidenceLabel(f.confidence);
    const lines: string[] = [];
    lines.push(
      `For ${meal.toLowerCase()} on ${fmtLongDate(date)} (${f.expectedGuests} expected guests — ${f.guestsSource === "input" ? "the guest count you supplied" : `weighted recent ${weekdayName(date)} history`}), the forecast points to about ${f.forecastConsumption.toFixed(0)} portions consumed (${f.ratePerGuest.toFixed(2)} per guest).`,
    );
    lines.push("");
    lines.push(`Recommended production: ${f.recommendedProduction} portions (forecast consumption + ${(f.bufferPct * 100).toFixed(0)}% safety buffer, rounded up to 5-portion increments). At that level, expected surplus is ~${f.expectedSurplus.toFixed(0)} portions (${f.expectedSurplusPct.toFixed(1)}% of production) and the estimated food cost is AED ${f.recommendedCost.toFixed(2)}.`);
    if (cost) {
      const diff = cost.totalCost - f.recommendedCost;
      lines.push(
        cost.source === "saved_plan"
          ? `For comparison, the currently saved plan (scaled to ${cost.guests} guests) costs AED ${cost.totalCost.toFixed(2)} — ${Math.abs(diff) < 0.01 ? "the same as the recommended level" : `AED ${Math.abs(diff).toFixed(2)} ${diff > 0 ? "more" : "less"} than the recommended level`}.`
          : `With no saved plan for this service, the cost above is based on the forecast-recommended menu.`,
      );
    }
    lines.push("");
    lines.push("Dish-level recommendations (forecast demand + buffer):");
    for (const r of f.recipes.filter((x) => x.observations > 0).slice(0, 6)) {
      lines.push(`- ${r.name}: ${r.recommendedProduction} portions (history: ${(r.historicalRate * 100).toFixed(0)} per 100 guests, ${r.historicalDiscardPct ?? 0}% of production discarded) — AED ${r.recommendedCost.toFixed(2)}`);
    }
    lines.push("");
    lines.push("Why:");
    for (const reason of f.reasons) lines.push(`- ${reason}`);
    lines.push("");
    lines.push(`Confidence: ${f.confidence}% (${label.label.toLowerCase()}) based on ${f.observations} closed ${meal.toLowerCase()} services.`);
    if (f.historical.sameWeekday) {
      const sw = f.historical.sameWeekday;
      lines.push(`Last ${weekdayName(date)} service (${fmtDate(sw.date)}): ${sw.guests} guests, produced ${sw.produced}, consumed ${sw.consumed}, discarded ${sw.discarded} (${sw.surplusPct}% surplus). Window average: produced ${f.historical.avgProduced}, consumed ${f.historical.avgConsumed}, efficiency ${f.historical.efficiencyPct}%.`);
    }
    if (f.warnings.length > 0) lines.push(`Note: ${f.warnings.join(" ")}`);
    if (!dateInfo.explicit) lines.push(`I assumed tomorrow (${fmtDate(date)}) — tell me if you meant another day.`);
    return reply(lines.join("\n"));
  }

  // ---- Waste / surplus ----
  if (HAS(q, /\b(waste|wasted|wasting|surplus|leftover|left over|discard|discarded|thrown)\b/)) {
    const explicitDays = q.match(/\b(\d+)\s*days?\b/);
    let days = 7;
    if (explicitDays) days = Math.min(30, Math.max(1, Number(explicitDays[1])));
    else if (HAS(q, /\b(yesterday|today)\b/)) days = 1;
    else if (HAS(q, /\bmonth\b/)) days = 30;
    const outcome = run("calculate_food_surplus", { days });
    if (!outcome.ok) return reply(`I couldn't calculate surplus: ${outcome.error}`, { needsClarification: true });
    const w = outcome.result as WasteSummary;
    const byMealQuestion = HAS(q, /\b(which|what) (meals?|services?|times?)\b/);
    const heading =
      days === 1
        ? `${fmtDate(w.toDate)} (the most recent closed day — "yesterday" in this demo dataset)`
        : `the last ${days} days (${fmtDate(w.fromDate)} – ${fmtDate(w.toDate)})`;
    const lines: string[] = [];
    if (byMealQuestion) {
      const sorted = [...w.patterns].filter((p) => p.label.endsWith("service")).sort((a, b) => b.surplusPct - a.surplusPct);
      lines.push(`Meals ranked by surplus over ${heading} (surplus = produced − consumed):`);
      sorted.forEach((p, i) => lines.push(`${i + 1}. ${p.label}: ${p.surplusPct}% surplus, ${p.wastePct}% discarded — ${p.detail}`));
      lines.push("");
      lines.push("Dishes with the most discarded value:");
      for (const r of w.topWasteRecipes.slice(0, 4)) {
        lines.push(`- ${r.name} (${r.mealType}): produced ${r.produced}, consumed ${r.consumed}, surplus ${r.surplus} (${r.surplusPct}%), discarded ${r.discarded} (${r.wastePct}% of production) — AED ${r.discardCost.toFixed(2)} discarded, of which AED ${r.preventableCost.toFixed(2)} preventable.`);
      }
    } else {
      lines.push(`Over ${heading}: ${w.totals.produced} portions produced, ${w.totals.consumed} consumed, ${w.totals.surplus} surplus (${w.totals.surplusPct}%). Of the surplus, ${w.totals.discarded} portions were discarded (${w.totals.wastePct}% of production) worth AED ${w.totals.discardCost.toFixed(2)}; ${w.totals.usableSurplus} portions stayed usable (not all leftovers are thrown away).`);
      lines.push("");
      lines.push("Biggest contributors:");
      for (const r of w.topWasteRecipes.slice(0, 5)) {
        lines.push(`- ${r.name} (${r.mealType}): produced ${r.produced}, consumed ${r.consumed}, surplus ${r.surplus} (${r.surplusPct}% of production), discarded ${r.discarded} (${r.wastePct}%) — discarded value AED ${r.discardCost.toFixed(2)}.`);
      }
      lines.push("");
      const top = w.topWasteRecipes[0];
      if (top) {
        lines.push(`Why: production ran consistently above real consumption. ${top.name} was the largest driver — ${top.wastePct}% of what was produced was discarded, and ${w.preventable.portions > 0 ? `${w.preventable.portions} surplus portions (AED ${w.preventable.cost.toFixed(2)}) were produced above the forecast demand + ${(hotel.buffer_pct * 100).toFixed(0)}% buffer, i.e. preventable` : "production stayed close to the buffer-trimmed recommendation"}.`);
      }
      if (w.patterns.length > 0) {
        lines.push("");
        lines.push("Patterns:");
        for (const p of w.patterns) lines.push(`- ${p.label}: ${p.detail} (${p.wastePct}% discarded).`);
      }
      if (w.adjustments.length > 0) {
        lines.push("");
        lines.push("Recommended production adjustments:");
        for (const a of w.adjustments.slice(0, 4)) lines.push(`- ${a.name} (${a.mealType}): avg ${a.fromAvg} → ${a.toAvg} portions/day. ${a.note}`);
      }
    }
    return reply(lines.join("\n"));
  }

  // ---- Inventory / expiry / purchasing ----
  if (HAS(q, /\b(expir\w*|inventory|stock|purchase|buy|reorder|shortage|short|stockout|which ingredient|order first|order)\b/)) {
    const outcome = run("analyze_inventory", {});
    if (!outcome.ok) return reply(`I couldn't analyze inventory: ${outcome.error}`, { needsClarification: true });
    const inv = outcome.result as InventoryAnalysis;
    const lines: string[] = [];
    if (HAS(q, /\b(expir)/)) {
      lines.push(`Ingredients expiring within 3 days (as of ${fmtDate(DEMO_TODAY)}):`);
      if (inv.expiring.length === 0) lines.push("- None — no stock expires within the next 3 days.");
      for (const item of inv.expiring) {
        lines.push(`- ${item.name}: ${item.stockQty} ${item.unit} (AED ${item.stockValue.toFixed(2)}) expires ${fmtDate(item.expiresOn)} — in ${item.daysToExpiry} day${item.daysToExpiry === 1 ? "" : "s"}.`);
      }
      lines.push("");
      lines.push(`Value at risk: AED ${inv.expiringValueAtRisk.toFixed(2)}. Use these first in upcoming services and avoid re-ordering them.`);
      const expired = inv.ingredients.filter((i) => i.status === "expired");
      if (expired.length > 0) lines.push(`Already expired and unusable: ${expired.map((i) => i.name).join(", ")}.`);
    }
    if (HAS(q, /\b(purchase|buy|reorder|order|shortage|short)\b/) || !HAS(q, /\b(expir)/)) {
      if (lines.length > 0) lines.push("");
      lines.push(`Purchase priority (plan requirement for ${fmtDate(inv.scope.from)} – ${fmtDate(inv.scope.to)} netted against usable stock):`);
      if (inv.procurement.length === 0) {
        lines.push("- Nothing to buy — existing stock covers the saved plan for every ingredient.");
      } else {
        inv.procurement.slice(0, 5).forEach((line, i) => {
          lines.push(`${i + 1}. ${line.name}: buy ${line.qty} ${line.unit} from ${line.supplier} (lead time ${line.leadDays}d, AED ${line.cost.toFixed(2)}), needed by ${fmtDate(line.neededBy)}. ${line.reason}`);
        });
        lines.push("");
        lines.push(`Total procurement estimate: AED ${inv.totalProcurementCost.toFixed(2)} across ${inv.procurement.length} ingredient${inv.procurement.length === 1 ? "" : "s"} and ${inv.bySupplier.length} supplier${inv.bySupplier.length === 1 ? "" : "s"}. First to order: ${inv.procurement[0].name} — ${inv.procurement[0].supplier} has the longest lead time (${inv.procurement[0].leadDays} days).`);
      }
      if (inv.expiring.length > 0) lines.push(`Note: ${inv.expiring.length} ingredient(s) expire within 3 days (${inv.expiring.map((i) => i.name).join(", ")}) — use that stock first; the purchase list already excludes stock that is sufficient.`);
    }
    let proposalId: string | undefined;
    if (HAS(q, /\b(should we (buy|order|purchase)|what (should|to) (we )?(buy|order|purchase)|(purchase|order|shopping) list|plan (the )?(orders?|purchas\w*))\b/)) {
      const proposal = createProcurementProposal(db, hotel, inv);
      if (proposal) {
        proposalId = proposal.id;
        lines.push("");
        lines.push(`I drafted proposal “${proposal.title}” (${proposal.summary}) — status: pending. Approving records the order list only; no supplier order or payment is placed automatically.`);
      }
    }
    return reply(lines.join("\n"), proposalId ? { proposalId } : {});
  }

  // ---- Weekly / daily budget status ----
  if (HAS(q, /\b(budget|exceed\w*|overspend|spending|spent)\b/)) {
    const overviewOutcome = run("get_hotel_overview", {});
    if (!overviewOutcome.ok) return reply(`I couldn't read the budget status: ${overviewOutcome.error}`, { needsClarification: true });
    const o = overviewOutcome.result as ReturnType<typeof getOverview>;
    const wb = weeklyBudgetStatus(db, hotel);
    const lines = [
      `Daily budget: AED ${hotel.daily_budget.toFixed(2)}. Today's saved plan costs AED ${o.totals.plannedCost.toFixed(2)} — ${o.totals.plannedCost > hotel.daily_budget ? `over by AED ${(o.totals.plannedCost - hotel.daily_budget).toFixed(2)} (${o.totals.budgetVariancePct.toFixed(1)}%)` : `within budget by AED ${(hotel.daily_budget - o.totals.plannedCost).toFixed(2)}`}.`,
      "",
      `Weekly budget (${fmtDate(wb.weekStart)} – ${fmtDate(wb.weekEnd)}): AED ${hotel.weekly_budget.toFixed(2)}.`,
      `- Already spent on closed days: AED ${wb.actualCost.toFixed(2)}`,
      `- Planned for today and the remaining scheduled days: AED ${wb.plannedCost.toFixed(2)}`,
      `- Projected week total: AED ${wb.total.toFixed(2)} → ${wb.overBudget ? `OVER budget by AED ${(-wb.variance).toFixed(2)} (${wb.overPct.toFixed(1)}% over)` : `within budget with AED ${wb.variance.toFixed(2)} remaining`}.`,
      "",
      wb.overBudget
        ? "To bring it back within budget, I can optimize a specific service: tell me the meal, guest count and target budget, or ask me to optimize tomorrow's breakfast. Any change to the saved plan requires your approval first."
        : "No corrective action is needed this week.",
    ];
    return reply(lines.join("\n"));
  }

  // ---- Efficiency comparison ----
  if (HAS(q, /\b(compare|comparison|efficien\w*|last week|previous week|vs\.? previous|trend)\b/)) {
    const outcome = run("get_historical_performance", { days: 7 });
    if (!outcome.ok) return reply(`I couldn't compute historical performance: ${outcome.error}`, { needsClarification: true });
    const p = outcome.result as HistoricalPerformance;
    const sign = (v: number) => `${v >= 0 ? "+" : ""}${v}`;
    const lines = [
      `This week (${fmtDate(p.current.from)} – ${fmtDate(p.current.to)}) vs last week (${fmtDate(p.previous.from)} – ${fmtDate(p.previous.to)}):`,
      `- Food efficiency (consumed ÷ produced): ${p.current.efficiencyPct}% vs ${p.previous.efficiencyPct}% (${sign(p.delta.efficiencyPts)} pts).`,
      `- Waste (discarded ÷ produced): ${p.current.wastePct}% vs ${p.previous.wastePct}% (${sign(p.delta.wastePts)} pts).`,
      `- Food expenditure: AED ${p.current.expenditure.toFixed(2)} vs AED ${p.previous.expenditure.toFixed(2)} (${sign(p.delta.expenditurePct)}%, AED ${sign(p.delta.expenditure)}).`,
      `- Discarded value: AED ${p.current.wasteCost.toFixed(2)} vs AED ${p.previous.wasteCost.toFixed(2)}.`,
      "",
      "By meal this week:",
      ...p.byMeal.map((m) => `- ${m.mealType}: efficiency ${m.efficiencyPct}%, waste ${m.wastePct}% (produced ${m.produced}, consumed ${m.consumed}).`),
      "",
      p.delta.efficiencyPts >= 0
        ? `Efficiency improved by ${p.delta.efficiencyPts} points — the gap between what was prepared and what was eaten narrowed.`
        : `Efficiency dropped by ${Math.abs(p.delta.efficiencyPts)} points — more was prepared relative to what was eaten than the week before.`,
    ];
    return reply(lines.join("\n"));
  }

  // ---- Recommendations ----
  if (HAS(q, /\b(recommend\w*|advice|advis[e]|what should (we|i) do|what can we improve|improve|suggest\w*|how can we)\b/)) {
    const outcome = run("generate_recommendations", {});
    if (!outcome.ok) return reply(`I couldn't generate recommendations: ${outcome.error}`, { needsClarification: true });
    const recs = outcome.result as Recommendation[];
    if (recs.length === 0) return reply("No operational issues stand out in the current data — waste, budget and stock are all within normal ranges.");
    const lines = [`Here are the recommendations ranked by priority for ${hotel.name}:`];
    recs.slice(0, 5).forEach((r, i) => {
      lines.push(`${i + 1}. [${r.priority.toUpperCase()}] ${r.title} — ${r.detail}${r.impactAed !== null ? ` (Estimated impact: AED ${r.impactAed.toFixed(2)}.)` : ""}`);
    });
    lines.push("", "Ask me to optimize a specific service if you want a ready-to-approve proposal.");
    return reply(lines.join("\n"));
  }

  // ---- Overview ----
  if (HAS(q, /\b(overview|summary|summar\w*|how are we|how's|how is|status|today|doing)\b/)) {
    const outcome = run("get_hotel_overview", {});
    if (!outcome.ok) return reply(`I couldn't read the overview: ${outcome.error}`, { needsClarification: true });
    const o = outcome.result as ReturnType<typeof getOverview>;
    const t = o.totals;
    const lines = [
      `Operational summary for ${hotel.name} — ${fmtLongDate(o.today)}:`,
      `- Expected guests today: ${t.expectedGuests} across Breakfast, Lunch and Dinner.`,
      `- Saved plan: ${t.plannedPortions} portions, costing AED ${t.plannedCost.toFixed(2)} against a daily budget of AED ${t.budget.toFixed(2)} (${t.plannedCost > t.budget ? `AED ${(t.plannedCost - t.budget).toFixed(2)} over` : `AED ${(t.budget - t.plannedCost).toFixed(2)} under`}).`,
      `- Forecast-recommended production: ${t.forecastProduction} portions for ${t.forecastConsumption.toFixed(0)} expected consumption → ~${t.expectedSurplus.toFixed(0)} surplus (${t.expectedSurplusPct.toFixed(1)}%), estimated waste cost AED ${t.expectedWasteCost.toFixed(2)}.`,
      `- Efficiency: ${t.efficiencyTodayPct}% forecast for today; ${t.efficiency7dPct}% over the last 7 closed days (waste ${t.wastePct7d}%).`,
      ...o.meals.map((m) => `- ${m.mealType}: ${m.expectedGuests} guests, planned ${m.plannedPortions} portions (AED ${m.plannedCost.toFixed(2)}), forecast recommends ${m.recommendedProduction}, confidence ${m.confidence}%.`),
      "",
      `Alerts: ${o.alerts.length === 0 ? "none." : o.alerts.map((a) => `${a.name} (${a.type}: ${a.detail})`).join("; ")}.`,
      `Pending proposals awaiting approval: ${o.openProposals}.`,
    ];
    return reply(lines.join("\n"));
  }

  // ---- Meal cost ----
  if (HAS(q, /\b(cost|costs|costing|price|priced|spend)\b/)) {
    const meal = extractMeal(q);
    if (!meal) {
      return reply("Which meal's cost would you like me to calculate — Breakfast, Lunch or Dinner? I can also use a guest count if you provide one.", { needsClarification: true });
    }
    const dateInfo = extractDate(q);
    const date = dateInfo.date ?? addDays(DEMO_TODAY, 1);
    const guests = extractGuests(q);
    const outcome = run("calculate_meal_cost", { date, mealType: meal, ...(guests ? { guests } : {}) });
    if (!outcome.ok) return reply(`I couldn't calculate the meal cost: ${outcome.error}`, { needsClarification: true });
    const cost = outcome.result as MealCostResult;
    const lines = [
      `Estimated food cost of ${meal.toLowerCase()} on ${fmtDate(date)} for ${cost.guests} guests (${cost.source === "saved_plan" ? "saved meal plan" : "forecast-based menu"}): AED ${cost.totalCost.toFixed(2)} total — AED ${cost.costPerGuest.toFixed(2)} per guest.`,
      "",
      "Per dish:",
      ...cost.lines.map((l) => `- ${l.recipeName} (${l.course}): ${l.portions} portions × AED ${l.costPerPortion.toFixed(2)} = AED ${l.cost.toFixed(2)}`),
      "",
      "Largest ingredient costs:",
      ...cost.ingredients.slice(0, 5).map((i) => `- ${i.name}: ${i.qty} ${i.unit} — AED ${i.cost.toFixed(2)}`),
    ];
    if (!dateInfo.explicit) lines.push("", `I assumed tomorrow (${fmtDate(date)}) — tell me if you meant another day.`);
    return reply(lines.join("\n"));
  }

  // ---- Unknown: ask for clarification instead of inventing ----
  return reply(
    `I'm not sure which part of hotel food operations you're asking about, and I won't guess or invent numbers. I can help with: demand forecasts, surplus and waste analysis, inventory and expiry, meal costs, budget optimization, recommendations, budget status and historical performance comparisons. Could you rephrase and include the meal (Breakfast, Lunch or Dinner) or the topic you mean?`,
    { needsClarification: true },
  );
}

// ---------- Optional live LLM path ----------

function systemPrompt(hotel: Hotel): string {
  return [
    `You are FoodWise AI, an operations assistant for ${hotel.name} (${hotel.city}, ${hotel.rooms} rooms).`,
    `Demo date is ${DEMO_TODAY} (treat this as today). Currency is AED. Meals are Breakfast, Lunch and Dinner.`,
    "You can only learn facts about the hotel by calling the provided tools. Never invent food prices, inventory quantities, guest numbers, waste percentages, financial savings or historical performance. If a tool result does not contain a number, say the information is unavailable.",
    "If the user's request is missing required details (for example no meal or date for a forecast, or missing guests/budget for optimization), ask a concise clarifying question instead of assuming values, unless a default is explicitly stated as an assumption.",
    "When you present the result of optimize_menu_budget, explain that a pending proposal was drafted for human approval; never claim it has been applied.",
    "Answer concisely with concrete figures and units from tool results. You have at most 4 tool steps.",
  ].join(" ");
}

type LiveResult = { ok: true; response: AgentResponse } | { ok: false; reason: "not configured" | "error"; detail?: string };

async function tryLiveAgent(db: DatabaseSync, hotel: Hotel, question: string): Promise<LiveResult> {
  const apiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, reason: "not configured" };
  const baseUrl = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.AI_MODEL || "gpt-4o-mini";
  const MAX_STEPS = 4;
  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: systemPrompt(hotel) },
    { role: "user", content: question },
  ];
  const tools: ToolCall[] = [];
  try {
    for (let step = 0; step < MAX_STEPS; step += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      let response: Response;
      try {
        response = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages, tools: TOOL_SCHEMAS, tool_choice: "auto", temperature: 0.2 }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      if (!response.ok) return { ok: false, reason: "error", detail: `HTTP ${response.status}` };
      const json = (await response.json()) as {
        choices?: Array<{ message?: { role?: string; content?: string | null; tool_calls?: Array<{ id: string; function?: { name?: string; arguments?: string } }> } }>;
      };
      const message = json.choices?.[0]?.message;
      if (!message) return { ok: false, reason: "error", detail: "empty model response" };
      if (message.tool_calls && message.tool_calls.length > 0) {
        messages.push(message as unknown as Record<string, unknown>);
        for (const call of message.tool_calls) {
          const name = call.function?.name as ToolName;
          const known = TOOL_SCHEMAS.some((s) => s.function.name === name);
          if (!known) {
            messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: "Unknown tool" }) });
            continue;
          }
          let args: Record<string, unknown> = {};
          try {
            const parsed = JSON.parse(call.function?.arguments || "{}");
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
          } catch {
            args = {};
          }
          const outcome = executeTool(db, hotel, name, args);
          tools.push({ name, args, ok: outcome.ok, summary: outcome.summary });
          let content = JSON.stringify(outcome.ok ? outcome.result : { error: outcome.error });
          if (name === "optimize_menu_budget" && outcome.ok) {
            const opt = outcome.result as OptimizerResult;
            if (!opt.alreadyWithinBudget && opt.changes.length > 0) {
              const proposal = createOptimizerProposal(db, hotel, opt, { note: "Drafted by the live AI assistant." });
              content = JSON.stringify({ ...opt, proposalId: proposal.id, proposalStatus: proposal.status });
            }
          }
          messages.push({ role: "tool", tool_call_id: call.id, content });
        }
        continue;
      }
      const answer = (message.content ?? "").trim();
      if (!answer) return { ok: false, reason: "error", detail: "empty answer" };
      const proposalId = extractProposalId(messages);
      return { ok: true, response: { mode: "live-ai", answer, tools, needsClarification: false, proposalId } };
    }
    return { ok: true, response: { mode: "live-ai", answer: "I reached the maximum number of tool steps for one question. Please narrow the question (for example, specify one meal and one date).", tools, needsClarification: true } };
  } catch (error) {
    return { ok: false, reason: "error", detail: error instanceof Error ? error.message : "request failed" };
  }
}

function extractProposalId(messages: Array<Record<string, unknown>>): string | undefined {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const content = messages[i].content;
    if (typeof content === "string" && content.includes("proposalId")) {
      const match = content.match(/"proposalId":"([^"]+)"/);
      if (match) return match[1];
    }
  }
  return undefined;
}

export async function runAgent(db: DatabaseSync, hotel: Hotel, user: { id: string; name: string }, question: string): Promise<AgentResponse> {
  const clean = question.trim().slice(0, 1000);
  let response: AgentResponse;
  const live = await tryLiveAgent(db, hotel, clean);
  if (live.ok) {
    response = live.response;
  } else {
    response = deterministicAnswer(db, hotel, clean, live.reason);
    if (live.reason === "error") {
      response.caveat = `Fallback mode: the live AI service was unavailable${live.detail ? ` (${live.detail})` : ""}, so this answer was produced by the deterministic tool engine using the same 8 server-side tools.`;
    }
  }
  db.prepare(
    "INSERT INTO agent_logs (id, hotel_id, user_id, question, tools, answer, mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    `log-${crypto.randomUUID()}`,
    hotel.id,
    user.id,
    clean,
    JSON.stringify(response.tools.map((t) => ({ name: t.name, args: t.args, ok: t.ok, summary: t.summary }))),
    response.answer,
    response.mode,
    nowIso(),
  );
  return response;
}

export function recentAgentLogs(db: DatabaseSync, hotelId: string, limit = 20): Array<{ id: string; question: string; tools: string; answer: string; mode: string; created_at: string; user_name?: string }> {
  return db
    .prepare(
      `SELECT l.id, l.question, l.tools, l.answer, l.mode, l.created_at, u.name AS user_name
       FROM agent_logs l LEFT JOIN users u ON u.id = l.user_id
       WHERE l.hotel_id = ? ORDER BY l.created_at DESC LIMIT ?`,
    )
    .all(hotelId, limit) as unknown as Array<{ id: string; question: string; tools: string; answer: string; mode: string; created_at: string; user_name?: string }>;
}

export function liveModeConfigured(): boolean {
  return Boolean(process.env.AI_API_KEY || process.env.OPENAI_API_KEY);
}
