import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { fmtDate, isIsoDate, nowIso, parseMeal, type MealType } from "./dates";
import { loadRecipes, roundMoney } from "./costing";
import type { OptimizerResult } from "./optimizer";
import type { InventoryAnalysis } from "./inventory";
import type { ServiceForecast } from "./forecast";
import type { Hotel, ProcurementItem, Proposal, ProposalChange, ProposalKind, ProposalPayload, ProposalStatus } from "./types";

interface Actor {
  id: string;
  name: string;
}

interface ChangePayload {
  date: string;
  mealType: MealType;
  guestCount?: number;
  budget?: number;
  originalCost?: number;
  optimizedCost?: number;
  savings?: number;
  changes: ProposalChange[];
  notes?: string[];
}

function getProposalRow(db: DatabaseSync, hotelId: string, id: string): Proposal | undefined {
  return db.prepare("SELECT * FROM proposals WHERE id = ? AND hotel_id = ?").get(id, hotelId) as unknown as Proposal | undefined;
}

export function listProposals(db: DatabaseSync, hotelId: string): Proposal[] {
  return db.prepare("SELECT * FROM proposals WHERE hotel_id = ? ORDER BY created_at DESC, id DESC").all(hotelId) as unknown as Proposal[];
}

export function getProposal(db: DatabaseSync, hotelId: string, id: string): Proposal | null {
  return getProposalRow(db, hotelId, id) ?? null;
}

function findPendingByTitle(db: DatabaseSync, hotelId: string, kind: ProposalKind, title: string): Proposal | undefined {
  return db
    .prepare("SELECT * FROM proposals WHERE hotel_id = ? AND kind = ? AND title = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1")
    .get(hotelId, kind, title) as unknown as Proposal | undefined;
}

function insertProposal(
  db: DatabaseSync,
  hotelId: string,
  input: {
    id?: string;
    kind: ProposalKind;
    title: string;
    summary: string;
    why: string;
    payload: ProposalPayload;
    originalCost?: number | null;
    optimizedCost?: number | null;
    savings?: number | null;
    note?: string | null;
  },
): Proposal {
  const id = input.id ?? `prop-${crypto.randomUUID()}`;
  db.prepare(
    `INSERT INTO proposals (id, hotel_id, kind, title, summary, why, payload, original_cost, optimized_cost, savings, status, created_at, decision_note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
  ).run(
    id,
    hotelId,
    input.kind,
    input.title,
    input.summary,
    input.why,
    JSON.stringify(input.payload),
    input.originalCost ?? null,
    input.optimizedCost ?? null,
    input.savings ?? null,
    nowIso(),
    input.note ?? null,
  );
  return getProposalRow(db, hotelId, id)!;
}

export function createOptimizerProposal(
  db: DatabaseSync,
  hotel: Hotel,
  opt: OptimizerResult,
  opts: { id?: string; note?: string } = {},
): Proposal {
  const payload: ProposalPayload = {
    date: opt.date,
    mealType: opt.mealType,
    guests: opt.guests,
    guestCount: opt.guests,
    budget: opt.budget,
    originalCost: opt.originalCost,
    optimizedCost: opt.optimizedCost,
    savings: opt.savings,
    changes: opt.changes,
    notes: opt.notes,
    meetsBudget: opt.meetsBudget,
    remainingOver: opt.remainingOver,
  } as ProposalPayload;
  const summary = opt.changes.length === 0
    ? `${opt.mealType} plan for ${opt.guests} guests on ${fmtDate(opt.date)} already fits the AED ${opt.budget.toFixed(0)} budget (costs AED ${opt.originalCost.toFixed(2)}). No change proposed.`
    : `Optimized ${opt.mealType.toLowerCase()} menu for ${opt.guests} guests on ${fmtDate(opt.date)}: AED ${opt.originalCost.toFixed(2)} → AED ${opt.optimizedCost.toFixed(2)} (saves AED ${opt.savings.toFixed(2)} against a AED ${opt.budget.toFixed(2)} budget). ${opt.meetsBudget ? "Meets the budget." : `Still AED ${opt.remainingOver.toFixed(2)} over budget — service floors kept.`}`;
  const title = `Budget-aware menu — ${opt.mealType} ${fmtDate(opt.date)} (${opt.guests} guests, AED ${opt.budget.toFixed(0)} budget)`;
  if (!opts.id) {
    const pending = findPendingByTitle(db, hotel.id, "budget_optimization", title);
    if (pending) return pending;
  }
  return insertProposal(db, hotel.id, {
    id: opts.id,
    kind: "budget_optimization",
    title,
    summary,
    why: opt.notes.join(" "),
    payload,
    originalCost: opt.originalCost,
    optimizedCost: opt.optimizedCost,
    savings: opt.savings,
    note: opts.note,
  });
}

export function createAdjustmentProposal(
  db: DatabaseSync,
  hotel: Hotel,
  forecast: ServiceForecast,
  opts: { id?: string } = {},
): Proposal | null {
  if (forecast.insufficientData) return null;
  const recipes = loadRecipes(db, hotel.id);
  const planRows = db
    .prepare("SELECT recipe_id, portions FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .all(hotel.id, forecast.date, forecast.mealType) as unknown as Array<{ recipe_id: string; portions: number }>;
  const planMap = new Map(planRows.map((row) => [row.recipe_id, row.portions]));
  const changes: ProposalChange[] = [];
  let originalCost = 0;
  let optimizedCost = 0;
  for (const rec of forecast.recipes) {
    const from = planMap.get(rec.recipeId) ?? 0;
    const to = rec.recommendedProduction;
    originalCost += from * rec.costPerPortion;
    optimizedCost += to * rec.costPerPortion;
    if (from === to) continue;
    const delta = to - from;
    changes.push({
      recipeId: rec.recipeId,
      recipeName: rec.name,
      fromPortions: from,
      toPortions: to,
      reason:
        delta < 0
          ? `Right-size to forecast: ${forecast.expectedGuests} guests × ${rec.historicalRate.toFixed(3)} expected take-up (history) + ${(forecast.bufferPct * 100).toFixed(0)}% buffer → ${to} portions. History: ${rec.historicalDiscardPct ?? 0}% of production discarded.`
          : `Raise to forecast recommendation: ${forecast.expectedGuests} guests × ${rec.historicalRate.toFixed(3)} expected take-up + ${(forecast.bufferPct * 100).toFixed(0)}% buffer → ${to} portions.`,
    });
  }
  if (changes.length === 0) return null;
  originalCost = roundMoney(originalCost);
  optimizedCost = roundMoney(optimizedCost);
  const savings = roundMoney(originalCost - optimizedCost);
  const payload: ProposalPayload = { date: forecast.date, mealType: forecast.mealType, changes };
  const title = `Apply forecast production plan — ${forecast.mealType} ${fmtDate(forecast.date)}`;
  if (!opts.id) {
    const pending = findPendingByTitle(db, hotel.id, "production_adjustment", title);
    if (pending) return pending;
  }
  return insertProposal(db, hotel.id, {
    id: opts.id,
    kind: "production_adjustment",
    title,
    summary: `Aligns ${changes.length === 1 ? "1 dish" : `${changes.length} dishes`} on ${fmtDate(forecast.date)} ${forecast.mealType.toLowerCase()} with the weighted forecast (${forecast.confidence}% confidence). Planned food cost AED ${originalCost.toFixed(2)} → AED ${optimizedCost.toFixed(2)}${savings >= 0 ? ` (saves AED ${savings.toFixed(2)})` : ` (+AED ${Math.abs(savings).toFixed(2)})`}.`,
    why: `${forecast.reasons.join(" ")} ${forecast.warnings.join(" ")}`.trim(),
    payload,
    originalCost,
    optimizedCost,
    savings,
  });
}

export function createProcurementProposal(db: DatabaseSync, hotel: Hotel, inventory: InventoryAnalysis): Proposal | null {
  if (inventory.procurement.length === 0) return null;
  const items: ProcurementItem[] = inventory.procurement.map((line) => ({
    ingredientId: line.ingredientId,
    name: line.name,
    unit: line.unit,
    qty: line.qty,
    unitPrice: line.unitPrice,
    cost: line.cost,
    supplier: line.supplier,
  }));
  const payload: ProposalPayload = {
    date: inventory.scope.from,
    horizonDays: inventory.scope.days.length,
    items,
    total: inventory.totalProcurementCost,
  };
  const title = `Procurement list — ${fmtDate(inventory.scope.from)} to ${fmtDate(inventory.scope.to)}`;
  const pending = findPendingByTitle(db, hotel.id, "procurement", title);
  if (pending) return pending;
  return insertProposal(db, hotel.id, {
    kind: "procurement",
    title,
    summary: `${items.length} ingredient${items.length === 1 ? "" : "s"} need purchasing for the planned ${inventory.scope.days.length}-day menu, total AED ${inventory.totalProcurementCost.toFixed(2)} across ${inventory.bySupplier.length} supplier${inventory.bySupplier.length === 1 ? "" : "s"}. Approval records the order list only — no supplier order or payment is placed automatically.`,
    why: `Requirements come from the saved meal plan netted against usable stock (expired stock excluded). Purchases are only proposed where requirement exceeds usable stock. Order priority follows supplier lead time: ${inventory.procurement.slice(0, 3).map((line) => `${line.name} (${line.leadDays}d lead)`).join(", ")}.`,
    payload,
    originalCost: null,
    optimizedCost: inventory.totalProcurementCost,
    savings: null,
  });
}

function applyPlanChanges(
  db: DatabaseSync,
  hotel: Hotel,
  payload: ChangePayload,
  actor: Actor,
  now: string,
): { ok: true; applied: number } | { ok: false; error: string } {
  const date = payload.date;
  const mealType = parseMeal(payload.mealType);
  if (!isIsoDate(date)) return { ok: false, error: "Proposal has an invalid date." };
  if (!mealType) return { ok: false, error: "Proposal has an invalid meal type." };
  if (!Array.isArray(payload.changes)) return { ok: false, error: "Proposal has no changes to apply." };
  const recipes = loadRecipes(db, hotel.id);
  const service = db
    .prepare("SELECT expected_guests FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .get(hotel.id, date, mealType) as { expected_guests: number } | undefined;
  const explicitGuests =
    typeof payload.guestCount === "number" && Number.isFinite(payload.guestCount) && payload.guestCount > 0
      ? Math.round(payload.guestCount)
      : null;
  const guests = explicitGuests ?? service?.expected_guests ?? 0;
  let applied = 0;
  const deletePlan = db.prepare("DELETE FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ? AND recipe_id = ?");
  const updatePlan = db.prepare(
    "UPDATE plan_entries SET portions = ?, updated_at = ?, updated_by = ? WHERE hotel_id = ? AND date = ? AND meal_type = ? AND recipe_id = ?",
  );
  const updatePlanWithGuests = db.prepare(
    "UPDATE plan_entries SET portions = ?, guests = ?, updated_at = ?, updated_by = ? WHERE hotel_id = ? AND date = ? AND meal_type = ? AND recipe_id = ?",
  );
  const insertPlan = db.prepare(
    "INSERT INTO plan_entries (id, hotel_id, date, meal_type, recipe_id, guests, portions, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  for (const change of payload.changes) {
    const recipe = recipes.get(change.recipeId);
    if (!recipe) return { ok: false, error: "Proposal references a recipe outside this hotel." };
    if (recipe.meal_type !== mealType) return { ok: false, error: `${recipe.name} is not on the ${mealType} menu.` };
    const to = Number(change.toPortions);
    if (!Number.isFinite(to) || to < 0 || to > 100000) return { ok: false, error: `Invalid portion quantity for ${recipe.name}.` };
    if (to === 0) {
      deletePlan.run(hotel.id, date, mealType, recipe.id);
      applied += 1;
      continue;
    }
    const existing = db
      .prepare("SELECT id FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ? AND recipe_id = ?")
      .get(hotel.id, date, mealType, recipe.id) as { id: string } | undefined;
    if (existing) {
      if (explicitGuests !== null) {
        updatePlanWithGuests.run(to, explicitGuests, now, actor.name, hotel.id, date, mealType, recipe.id);
      } else {
        updatePlan.run(to, now, actor.name, hotel.id, date, mealType, recipe.id);
      }
    } else {
      insertPlan.run(`plan-${hotel.id}-${date}-${mealType}-${recipe.id}`, hotel.id, date, mealType, recipe.id, guests, to, now, actor.name);
    }
    applied += 1;
  }
  return { ok: true, applied };
}

export function decideProposal(
  db: DatabaseSync,
  hotel: Hotel,
  actor: Actor,
  proposalId: string,
  action: "approve" | "reject" | "edit",
  opts: { note?: string; changes?: Array<{ recipeId: string; toPortions: number }>; items?: Array<{ ingredientId: string; qty: number }> } = {},
): { ok: true; proposal: Proposal; message: string } | { ok: false; error: string } {
  const existing = getProposalRow(db, hotel.id, proposalId);
  if (!existing) return { ok: false, error: "Proposal not found." };
  if (existing.status !== "pending") {
    return { ok: false, error: `This proposal was already ${existing.status} and can no longer be changed.` };
  }
  const now = nowIso();
  const payload = JSON.parse(existing.payload) as Record<string, unknown>;
  const note = typeof opts.note === "string" ? opts.note.trim().slice(0, 400) : "";

  if (action === "edit") {
    if (existing.kind === "procurement") {
      if (!Array.isArray(opts.items) || opts.items.length === 0) return { ok: false, error: "No item changes supplied." };
      const items = payload.items as ProcurementItem[];
      for (const override of opts.items) {
        const qty = Number(override.qty);
        if (!Number.isFinite(qty) || qty < 0 || qty > 100000) return { ok: false, error: "Quantities must be non-negative numbers." };
        const item = items.find((row) => row.ingredientId === override.ingredientId);
        if (!item) return { ok: false, error: "Unknown procurement item." };
        item.qty = qty;
        item.cost = roundMoney(qty * item.unitPrice);
      }
      const total = roundMoney(items.reduce((sum, item) => sum + item.cost, 0));
      payload.total = total;
      db.prepare("UPDATE proposals SET payload = ?, optimized_cost = ?, summary = ?, decision_note = ? WHERE id = ? AND hotel_id = ?").run(
        JSON.stringify(payload),
        total,
        `Edited by ${actor.name}: ${items.length} item(s), total AED ${total.toFixed(2)}. Pending approval — no orders are placed automatically.`,
        note || `Quantities edited by ${actor.name}.`,
        proposalId,
        hotel.id,
      );
      return { ok: true, proposal: getProposalRow(db, hotel.id, proposalId)!, message: "Procurement list updated — still pending approval." };
    }

    if (!Array.isArray(opts.changes) || opts.changes.length === 0) return { ok: false, error: "No portion changes supplied." };
    const changes = payload.changes as ProposalChange[];
    const recipes = loadRecipes(db, hotel.id);
    for (const override of opts.changes) {
      const to = Number(override.toPortions);
      if (!Number.isFinite(to) || to < 0 || to > 100000) return { ok: false, error: "Portions must be non-negative numbers." };
      const change = changes.find((c) => c.recipeId === override.recipeId);
      if (!change) return { ok: false, error: "Only proposed recipe changes can be edited." };
      const floor = Math.round(change.toPortions * 0.85 / 5) * 5;
      if (existing.kind === "budget_optimization" && to > 0 && to < Math.min(change.toPortions, floor)) {
        return { ok: false, error: `${change.recipeName} cannot go below the service floor of ${floor} portions.` };
      }
      change.toPortions = to;
    }
    if (existing.kind === "budget_optimization") {
      const budget = Number(payload.budget) || 0;
      const baselineCost = existing.original_cost ?? 0;
      const deltaCost = changes.reduce((sum, c) => sum + (c.toPortions - c.fromPortions) * (recipes.get(c.recipeId)?.costPerPortion ?? 0), 0);
      const optimized = roundMoney(Math.max(0, baselineCost + deltaCost));
      const savings = roundMoney(Math.max(0, baselineCost - optimized));
      payload.optimizedCost = optimized;
      payload.savings = savings;
      payload.meetsBudget = optimized <= budget;
      payload.remainingOver = roundMoney(Math.max(0, optimized - budget));
      db.prepare(
        "UPDATE proposals SET payload = ?, optimized_cost = ?, savings = ?, summary = ?, decision_note = ? WHERE id = ? AND hotel_id = ?",
      ).run(
        JSON.stringify(payload),
        optimized,
        savings,
        `Edited by ${actor.name}: ${budget > 0 ? (optimized <= budget ? "still within" : `still AED ${(optimized - budget).toFixed(2)} over`) : "adjusted"} the AED ${budget.toFixed(2)} budget — optimized cost AED ${optimized.toFixed(2)} (saves AED ${savings.toFixed(2)}). Pending approval.`,
        note || `Portions edited by ${actor.name}.`,
        proposalId,
        hotel.id,
      );
      return { ok: true, proposal: getProposalRow(db, hotel.id, proposalId)!, message: "Edited proposal recalculated — still pending approval." };
    }
    db.prepare("UPDATE proposals SET payload = ?, decision_note = ? WHERE id = ? AND hotel_id = ?").run(
      JSON.stringify(payload),
      note || `Portions edited by ${actor.name}.`,
      proposalId,
      hotel.id,
    );
    return { ok: true, proposal: getProposalRow(db, hotel.id, proposalId)!, message: "Proposal updated — still pending approval." };
  }

  if (action === "reject") {
    db.prepare("UPDATE proposals SET status = 'rejected', decided_at = ?, decided_by = ?, decision_note = ? WHERE id = ? AND hotel_id = ?").run(
      now,
      actor.name,
      note || "Rejected — no changes applied.",
      proposalId,
      hotel.id,
    );
    db.prepare("INSERT INTO activity (id, hotel_id, at, kind, text) VALUES (?, ?, ?, 'approval', ?)").run(
      `act-${crypto.randomUUID()}`,
      hotel.id,
      now,
      `${actor.name} rejected “${existing.title}”. No changes were applied.`,
    );
    return { ok: true, proposal: getProposalRow(db, hotel.id, proposalId)!, message: "Proposal rejected. No data was changed." };
  }

  // Approve — this is the only path that applies a proposed change to operational data.
  db.exec("BEGIN IMMEDIATE");
  try {
    let message = "";
    if (existing.kind === "procurement") {
      message = "Procurement list approved for manual ordering. No supplier order or payment was placed automatically.";
    } else {
      const result = applyPlanChanges(db, hotel, payload as unknown as ChangePayload, actor, now);
      if (!result.ok) {
        db.exec("ROLLBACK");
        return { ok: false, error: result.error };
      }
      const dateLabel = fmtDate(String(payload.date));
      message = `Approved: ${result.applied} plan change${result.applied === 1 ? "" : "s"} applied to ${payload.mealType} on ${dateLabel}.`;
      db.prepare("INSERT INTO activity (id, hotel_id, at, kind, text) VALUES (?, ?, ?, 'plan', ?)").run(
        `act-${crypto.randomUUID()}`,
        hotel.id,
        now,
        `${actor.name} approved “${existing.title}” — ${result.applied} plan line(s) updated.`,
      );
    }
    db.prepare("UPDATE proposals SET status = 'approved', decided_at = ?, decided_by = ?, decision_note = ? WHERE id = ? AND hotel_id = ?").run(
      now,
      actor.name,
      note || "Approved.",
      proposalId,
      hotel.id,
    );
    db.prepare("INSERT INTO activity (id, hotel_id, at, kind, text) VALUES (?, ?, ?, 'approval', ?)").run(
      `act-${crypto.randomUUID()}`,
      hotel.id,
      now,
      `${actor.name} approved “${existing.title}”. ${message}`,
    );
    db.exec("COMMIT");
    return { ok: true, proposal: getProposalRow(db, hotel.id, proposalId)!, message };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function recordActivity(db: DatabaseSync, hotelId: string, kind: string, text: string): void {
  db.prepare("INSERT INTO activity (id, hotel_id, at, kind, text) VALUES (?, ?, ?, ?, ?)").run(
    `act-${crypto.randomUUID()}`,
    hotelId,
    nowIso(),
    kind,
    text,
  );
}
