import { NextResponse } from "next/server";
import { mutateDB } from "@/lib/store";
import type { RedistributionRequest, RequestStatus } from "@/lib/types";

type Action = "approve" | "cancel" | "accept" | "decline" | "collect" | "complete";

const TRANSITIONS: Record<
  Action,
  { from: RequestStatus[]; to: RequestStatus; actor: "manager" | "partner" }
> = {
  approve: { from: ["awaiting_approval"], to: "awaiting_partner", actor: "manager" },
  cancel: {
    from: ["awaiting_approval", "awaiting_partner", "collection_scheduled"],
    to: "cancelled",
    actor: "manager",
  },
  accept: { from: ["awaiting_partner"], to: "collection_scheduled", actor: "partner" },
  decline: { from: ["awaiting_partner"], to: "declined", actor: "partner" },
  collect: { from: ["collection_scheduled"], to: "collected", actor: "partner" },
  complete: { from: ["collected"], to: "completed", actor: "partner" },
};

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id : "";
  const rawAction = typeof body.action === "string" ? body.action : "";
  const note = typeof body.note === "string" ? body.note.slice(0, 240) : "";

  if (!id || !(rawAction in TRANSITIONS)) {
    return NextResponse.json({ error: "Unknown request action." }, { status: 400 });
  }
  const action = rawAction as Action;
  const transition = TRANSITIONS[action];

  try {
    const updated = await mutateDB<RedistributionRequest>((db) => {
      const target = db.requests.find((r) => r.id === id);
      if (!target) throw new Error("Request not found.");
      if (!transition.from.includes(target.status)) {
        throw new Error("This request cannot move to that state right now. Refresh the page.");
      }

      const partner = db.partners.find((p) => p.id === target.partnerId);
      const record = db.surplusRecords.find((r) => r.id === target.surplusRecordId);
      const now = new Date().toISOString();
      const actorName =
        transition.actor === "manager" ? db.business.manager : partner?.name ?? "Demo partner";

      const texts: Record<Action, string> = {
        approve: `${actorName} approved the request and sent it to ${partner?.name ?? "the partner"}.`,
        cancel: `${actorName} cancelled the request.`,
        accept: `${actorName} accepted. Collection scheduled for ${target.window}.`,
        decline: `${actorName} declined the request${note ? ` — ${note}` : "."}`,
        collect: `${actorName} confirmed collection during the ${target.window} window. Cold chain checked on pickup.`,
        complete: `${actorName} marked the request completed. ${target.qtyKg.toFixed(1)} kg received.`,
      };

      target.status = transition.to;
      target.updatedAt = now;
      target.events.push({ at: now, actor: transition.actor, text: texts[action] });

      if (action === "complete" && record) {
        record.outcome = "requested";
        db.activity.push({
          id: crypto.randomUUID(),
          at: now,
          kind: "learning",
          text: `FoodWise logged the outcome of ${target.code}: ${target.qtyKg.toFixed(1)} kg redistributed. Friday guidance keeps this learning.`,
        });
      }

      db.activity.push({
        id: crypto.randomUUID(),
        at: now,
        kind: transition.actor === "partner" ? "partner" : "request",
        text: `${target.code} · ${texts[action]}`,
      });

      return target;
    });

    return NextResponse.json({ ok: true, request: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update the request.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
