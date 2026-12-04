import { NextResponse } from "next/server";
import { mutateDB } from "@/lib/store";
import { SAFETY_CHECKS } from "@/lib/status";
import type { SurplusRecord } from "@/lib/types";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id : "";
  const verifier = typeof body.verifier === "string" ? body.verifier.trim() : "";
  const checks = Array.isArray(body.checks)
    ? body.checks.filter((value): value is string => typeof value === "string")
    : [];
  const note = typeof body.note === "string" ? body.note.slice(0, 240) : undefined;

  if (!id || !verifier) {
    return NextResponse.json(
      { error: "A qualified staff member must sign off the verification." },
      { status: 400 },
    );
  }
  const missing = SAFETY_CHECKS.filter((check) => !checks.includes(check));
  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Complete every safety check before verifying (${missing.length} remaining).` },
      { status: 400 },
    );
  }

  try {
    const record = await mutateDB<SurplusRecord>((db) => {
      const target = db.surplusRecords.find((r) => r.id === id);
      if (!target) throw new Error("Surplus record not found.");
      if (target.category === "plate") {
        throw new Error("Plate waste can never be verified for redistribution.");
      }
      if (target.safety.status === "verified") throw new Error("This record is already verified.");

      const now = new Date().toISOString();
      target.safety = {
        status: "verified",
        verifiedBy: verifier,
        verifiedAt: now,
        checks,
        note,
      };
      db.activity.push({
        id: crypto.randomUUID(),
        at: now,
        kind: "safety",
        text: `${verifier} verified ${target.qtyKg.toFixed(1)} kg of ${target.dishName.toLowerCase()} against the safety checklist.`,
      });
      return target;
    });

    return NextResponse.json({ ok: true, record });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not verify the record.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
