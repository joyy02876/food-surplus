import { NextResponse } from "next/server";
import { isIsoDate, parseMeal } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { analyzeInventory } from "@/lib/inventory";
import { forecastService } from "@/lib/forecast";
import { optimizeMenuBudget } from "@/lib/optimizer";
import {
  createAdjustmentProposal,
  createOptimizerProposal,
  createProcurementProposal,
  decideProposal,
  getProposal,
  listProposals,
} from "@/lib/proposals";
import { fail, numField, readJson, textField, withUser } from "@/lib/api";

export async function GET(request: Request) {
  return withUser(async ({ hotel }) => {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const db = await getDb();
    if (id) {
      const proposal = getProposal(db, hotel.id, id);
      if (!proposal) return fail("Proposal not found.", 404);
      return NextResponse.json(proposal);
    }
    return NextResponse.json(listProposals(db, hotel.id));
  }, { readOnly: true });
}

export async function POST(request: Request) {
  return withUser(async ({ user, hotel }) => {
    const body = await readJson(request);
    const action = textField(body.action, 40);
    const db = await getDb();
    const actor = { id: user.id, name: user.name };

    if (action === "create_optimizer") {
      const date = typeof body.date === "string" ? body.date : "";
      const mealType = parseMeal(body.mealType);
      const guests = numField(body.guests);
      const budget = numField(body.budget);
      if (!isIsoDate(date)) return fail("A valid date (YYYY-MM-DD) is required.");
      if (!mealType) return fail("Meal type must be Breakfast, Lunch or Dinner.");
      if (guests === null || !Number.isInteger(guests) || guests < 1 || guests > 20000) return fail("Guest count must be a whole number between 1 and 20,000.");
      if (budget === null || budget <= 0 || budget > 10_000_000) return fail("Budget must be a positive number in AED.");
      const opt = optimizeMenuBudget(db, hotel, { date, mealType, guests, budget: Math.round(budget * 100) / 100 });
      if (opt.changes.length === 0) {
        return fail("This menu already fits the budget — there are no changes to propose.");
      }
      const proposal = createOptimizerProposal(db, hotel, opt, { note: `Created by ${user.name} from Budget-aware menu optimization.` });
      return NextResponse.json(proposal);
    }

    if (action === "create_adjustment") {
      const date = typeof body.date === "string" ? body.date : "";
      const mealType = parseMeal(body.mealType);
      const guestsRaw = body.guests === undefined || body.guests === null ? null : numField(body.guests);
      if (!isIsoDate(date)) return fail("A valid date (YYYY-MM-DD) is required.");
      if (!mealType) return fail("Meal type must be Breakfast, Lunch or Dinner.");
      if (guestsRaw !== null && (!Number.isInteger(guestsRaw) || guestsRaw < 1 || guestsRaw > 20000)) return fail("Guest count must be a whole number between 1 and 20,000.");
      const forecast = forecastService(db, hotel, date, mealType, guestsRaw !== null ? { expectedGuests: guestsRaw } : {});
      if (forecast.insufficientData) {
        return fail(`Not enough closed ${mealType.toLowerCase()} history before this date to recommend production. ${forecast.warnings.join(" ")}`.trim());
      }
      const proposal = createAdjustmentProposal(db, hotel, forecast);
      if (!proposal) return fail("The saved plan already matches the forecast recommendation for every dish on this service.");
      return NextResponse.json(proposal);
    }

    if (action === "create_procurement") {
      const date = typeof body.date === "string" && body.date ? body.date : undefined;
      if (date !== undefined && !isIsoDate(date)) return fail("A valid date (YYYY-MM-DD) is required.");
      const inventory = analyzeInventory(db, hotel, date ? { date } : {});
      const proposal = createProcurementProposal(db, hotel, inventory);
      if (!proposal) return fail("Usable stock covers the planned menu — nothing needs purchasing.");
      return NextResponse.json(proposal);
    }

    if (action === "approve" || action === "reject" || action === "edit") {
      const id = textField(body.id, 120);
      if (!id) return fail("Proposal id is required.");
      const note = textField(body.note, 400);
      let changes: Array<{ recipeId: string; toPortions: number }> | undefined;
      if (action === "edit" && Array.isArray(body.changes)) {
        changes = [];
        for (const raw of body.changes as unknown[]) {
          if (!raw || typeof raw !== "object") return fail("Invalid portion change.");
          const row = raw as Record<string, unknown>;
          const recipeId = typeof row.recipeId === "string" ? row.recipeId : "";
          const toPortions = numField(row.toPortions);
          if (!recipeId || toPortions === null) return fail("Each edit needs a recipe and a portion quantity.");
          changes.push({ recipeId, toPortions });
        }
      }
      let items: Array<{ ingredientId: string; qty: number }> | undefined;
      if (action === "edit" && Array.isArray(body.items)) {
        items = [];
        for (const raw of body.items as unknown[]) {
          if (!raw || typeof raw !== "object") return fail("Invalid procurement edit.");
          const row = raw as Record<string, unknown>;
          const ingredientId = typeof row.ingredientId === "string" ? row.ingredientId : "";
          const qty = numField(row.qty);
          if (!ingredientId || qty === null) return fail("Each edit needs an ingredient and a quantity.");
          items.push({ ingredientId, qty });
        }
      }
      const result = decideProposal(db, hotel, actor, id, action, { note, changes, items });
      if (!result.ok) return fail(result.error, 400);
      return NextResponse.json({ ...result.proposal, message: result.message });
    }

    return fail("Unknown proposal action.");
  });
}
