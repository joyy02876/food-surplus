import { readDB } from "@/lib/store";
import { fmtLongDate } from "@/lib/format";
import { todayISO } from "@/lib/clock";
import { Badge, Eyebrow } from "@/components/ui";
import { SurplusWorkspace } from "@/components/surplus-workspace";

export const dynamic = "force-dynamic";

export default async function SurplusPage() {
  const db = await readDB();
  const pending = db.surplusRecords.filter((record) => record.safety.status === "pending");
  const verified = db.surplusRecords.filter((record) => record.safety.status === "verified");
  const inCoordination = db.requests.filter((request) =>
    ["awaiting_approval", "awaiting_partner", "collection_scheduled"].includes(request.status),
  );

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Surplus detection · {fmtLongDate(todayISO())}</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink sm:text-[36px]">
            From photo to safe, coordinated surplus
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            Staff upload what remains, confirm the dish and measured weight, and a qualified person signs the
            safety checklist. Only then can FoodWise prepare a redistribution request for a demo partner.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="amber">{pending.length} awaiting sign-off</Badge>
          <Badge tone="sage">{verified.length} verified</Badge>
          <Badge tone="forest">{inCoordination.length} in coordination</Badge>
        </div>
      </section>

      <SurplusWorkspace
        dishes={db.dishes.map((dish) => ({ id: dish.id, name: dish.name, category: dish.category }))}
        partners={db.partners}
        staff={db.business.staff}
        records={db.surplusRecords}
        requests={db.requests.map((request) => ({
          id: request.id,
          code: request.code,
          status: request.status,
          surplusRecordId: request.surplusRecordId,
        }))}
        todayLabel={fmtLongDate(todayISO())}
      />

      <section className="rounded-2xl border border-line bg-ivory/60 p-4 text-[11px] leading-relaxed text-muted">
        <span className="font-semibold text-ink-soft">Responsible AI:</span> the vision step is a clearly
        labeled simulation and never estimates weight. It proposes a dish; staff confirm. FoodWise never
        certifies food safety, never sends a request without manager approval, and never contacts a real
        organisation — every partner here is fictional.
      </section>
    </div>
  );
}
