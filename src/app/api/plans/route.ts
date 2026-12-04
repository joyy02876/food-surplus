import { NextResponse } from "next/server";
import { mutateDB } from "@/lib/store";
import { tonightForecasts, tonightService } from "@/lib/plans";
import type { PrepDecision } from "@/lib/types";

export async function POST(request: Request) {
  let body: { dishId?: unknown; action?: unknown; portions?: unknown; note?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const dishId = typeof body.dishId === "string" ? body.dishId : "";
  const action = body.action === "reject" ? "reject" : body.action === "approve" ? "approve" : "";
  if (!dishId || !action) {
    return NextResponse.json({ error: "A dish and an action are required." }, { status: 400 });
  }

  try {
    const decision = await mutateDB<PrepDecision>((db) => {
      const service = tonightService(db);
      const forecast = tonightForecasts(db).find((f) => f.dishId === dishId);
      if (!forecast) throw new Error("That dish is not on tonight's menu.");

      let portions: number | undefined;
      if (action === "approve") {
        const raw = typeof body.portions === "number" ? body.portions : forecast.recommended;
        portions = Math.round(raw);
        if (!Number.isFinite(portions) || portions < 5 || portions > 2000) {
          throw new Error("Portions must be between 5 and 2000.");
        }
      }

      const entry: PrepDecision = {
        id: crypto.randomUUID(),
        serviceId: service.id,
        dishId,
        action: action === "approve" ? "approved" : "rejected",
        portions,
        previousPortions: forecast.habit,
        recommendedPortions: forecast.recommended,
        actor: db.business.manager,
        at: new Date().toISOString(),
        note: typeof body.note === "string" ? body.note.slice(0, 240) : undefined,
      };

      db.decisions.push(entry);
      db.activity.push({
        id: crypto.randomUUID(),
        at: entry.at,
        kind: "approval",
        text:
          action === "approve"
            ? `${entry.actor} approved ${portions} portions of ${forecast.dishName.toLowerCase()} for tonight (habit: ${forecast.habit}, recommendation: ${forecast.recommended}).`
            : `${entry.actor} dismissed the preparation recommendation for ${forecast.dishName.toLowerCase()}.`,
      });

      return entry;
    });

    return NextResponse.json({ ok: true, decision });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the decision.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
