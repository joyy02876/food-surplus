import { NextResponse } from "next/server";
import { mutateDB } from "@/lib/store";
import { foodCategoryMeta } from "@/lib/status";
import type { FoodCategory, SurplusRecord } from "@/lib/types";

const CATEGORIES: FoodCategory[] = ["untouched", "prepared", "plate"];
const STORAGE = ["Hot-held until close", "Chilled (≤5°C)", "Ambient (≤2h)"];

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const dishId = typeof body.dishId === "string" ? body.dishId : "";
  const category = typeof body.category === "string" ? (body.category as FoodCategory) : "prepared";
  const qtyKg = typeof body.qtyKg === "number" ? body.qtyKg : Number(body.qtyKg);
  const preparedAt = typeof body.preparedAt === "string" ? body.preparedAt : "";
  const storage = typeof body.storage === "string" ? body.storage : "";
  const confirmedBy = typeof body.confirmedBy === "string" ? body.confirmedBy.trim() : "";
  const tempChecked = body.tempChecked === true;

  if (!CATEGORIES.includes(category)) {
    return NextResponse.json({ error: "Choose a valid food category." }, { status: 400 });
  }
  if (!Number.isFinite(qtyKg) || qtyKg <= 0 || qtyKg > 500) {
    return NextResponse.json({ error: "Enter a measured quantity between 0 and 500 kg." }, { status: 400 });
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(preparedAt)) {
    return NextResponse.json({ error: "Enter the preparation time as HH:MM." }, { status: 400 });
  }
  if (!STORAGE.includes(storage)) {
    return NextResponse.json({ error: "Choose how the food has been stored." }, { status: 400 });
  }
  if (confirmedBy.length < 2 || confirmedBy.length > 80) {
    return NextResponse.json({ error: "Confirm the record with a staff name." }, { status: 400 });
  }

  const proposal =
    body.proposal && typeof body.proposal === "object"
      ? (body.proposal as { label?: string; confidence?: number })
      : undefined;
  const label = typeof proposal?.label === "string" ? proposal.label : undefined;
  const confidence =
    typeof proposal?.confidence === "number" ? Math.min(99, Math.max(1, proposal.confidence)) : 0;

  try {
    const record = await mutateDB<SurplusRecord>((db) => {
      const dish = db.dishes.find((d) => d.id === dishId);
      if (!dish) throw new Error("Choose a dish that exists on the menu.");

      const numericIds = db.surplusRecords
        .map((r) => Number(r.id.replace("sur-", "")))
        .filter((n) => Number.isFinite(n));
      const nextId = (numericIds.length ? Math.max(...numericIds) : 1000) + 1;
      const now = new Date().toISOString();

      const entry: SurplusRecord = {
        id: `sur-${nextId}`,
        serviceId: db.todayServiceId,
        dishId: dish.id,
        dishName: dish.name,
        category,
        qtyKg: Math.round(qtyKg * 10) / 10,
        preparedAt,
        storage,
        tempChecked,
        classification: {
          label: label ?? `${dish.name} — confirmed by staff`,
          confidence,
          simulated: true,
          note: label
            ? "Demo vision simulation — staff confirmed the dish and measured weight."
            : "Manual entry — no image analysis used.",
        },
        confirmedBy,
        createdAt: now,
        safety: { status: "pending" },
      };

      db.surplusRecords.push(entry);
      db.activity.push({
        id: crypto.randomUUID(),
        at: now,
        kind: "surplus",
        text: `${confirmedBy} recorded ${entry.qtyKg.toFixed(1)} kg of ${dish.name.toLowerCase()} (${foodCategoryMeta[category].label.toLowerCase()}). Safety verification pending.`,
      });

      return entry;
    });

    return NextResponse.json({ ok: true, record });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the surplus record.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
