import { NextResponse } from "next/server";
import { mutateDB } from "@/lib/store";
import { foodCategoryMeta } from "@/lib/status";
import type { RedistributionRequest } from "@/lib/types";

const WINDOWS = ["18:00 – 19:30", "19:30 – 21:00", "09:00 – 10:30"];
const PICKUP = "Loading dock B — Marina View Hotel, Dubai Marina";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const recordId = typeof body.recordId === "string" ? body.recordId : "";
  const partnerId = typeof body.partnerId === "string" ? body.partnerId : "";
  const window = typeof body.window === "string" && WINDOWS.includes(body.window)
    ? body.window
    : WINDOWS[0];
  const note = typeof body.note === "string" ? body.note.slice(0, 240) : undefined;

  if (!recordId || !partnerId) {
    return NextResponse.json(
      { error: "Choose verified surplus and a redistribution partner." },
      { status: 400 },
    );
  }

  try {
    const created = await mutateDB<RedistributionRequest>((db) => {
      const record = db.surplusRecords.find((r) => r.id === recordId);
      if (!record) throw new Error("Surplus record not found.");
      if (record.safety.status !== "verified") {
        throw new Error("Human safety verification is required before a request can be prepared.");
      }
      if (!foodCategoryMeta[record.category].eligible) {
        throw new Error("This food category is not eligible for redistribution.");
      }

      const existing = record.requestId
        ? db.requests.find((r) => r.id === record.requestId)
        : undefined;
      if (existing && !["declined", "cancelled"].includes(existing.status)) {
        throw new Error("This surplus already has an active request.");
      }

      const partner = db.partners.find((p) => p.id === partnerId);
      if (!partner) throw new Error("Choose a demo partner.");
      const dish = db.dishes.find((d) => d.id === record.dishId);
      if (!dish) throw new Error("The surplus dish no longer exists.");
      if (!partner.accepts.includes(dish.category)) {
        throw new Error(`${partner.name} does not accept ${dish.category.toLowerCase()} dishes.`);
      }

      const numbers = db.requests
        .map((r) => Number(r.code.replace("R-", "")))
        .filter((n) => Number.isFinite(n));
      const nextNumber = (numbers.length ? Math.max(...numbers) : 2000) + 1;
      const now = new Date().toISOString();

      const entry: RedistributionRequest = {
        id: `req-${nextNumber}`,
        code: `R-${nextNumber}`,
        surplusRecordId: record.id,
        partnerId,
        dishName: record.dishName,
        dishCategory: dish.category,
        qtyKg: record.qtyKg,
        pickupLocation: PICKUP,
        window,
        status: "awaiting_approval",
        createdBy: db.business.manager,
        createdAt: now,
        updatedAt: now,
        note,
        events: [
          {
            at: now,
            actor: "manager",
            text: `${db.business.manager} prepared a redistribution request from verified surplus. Awaiting approval.`,
          },
        ],
      };

      db.requests.push(entry);
      record.requestId = entry.id;
      db.activity.push({
        id: crypto.randomUUID(),
        at: now,
        kind: "request",
        text: `Request ${entry.code} created for ${entry.qtyKg.toFixed(1)} kg of ${record.dishName.toLowerCase()} — awaiting manager approval.`,
      });

      return entry;
    });

    return NextResponse.json({ ok: true, request: created });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create the request.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
