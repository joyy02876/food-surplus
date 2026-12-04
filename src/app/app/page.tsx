import Link from "next/link";
import { ArrowRight, ArrowUpRight, BrainCircuit, ShieldAlert } from "lucide-react";
import { readDB } from "@/lib/store";
import { buildBriefing } from "@/lib/briefing";
import { detectWastePatterns } from "@/lib/memory";
import { latestDecision, tonightForecasts, tonightService } from "@/lib/plans";
import { approvedPlanTotals } from "@/lib/plans";
import { fmtAed, fmtDate, fmtLongDate, fmtTime } from "@/lib/format";
import { requestStatusMeta, safetyMeta } from "@/lib/status";
import { Badge, ButtonLink, Card, Eyebrow, Meter, Stat, cx } from "@/components/ui";
import { DemoPath } from "@/components/demo-path";
import { RecommendationCards } from "@/components/recommendation-cards";
import { AgentConsole } from "@/components/agent-console";

export const dynamic = "force-dynamic";

function ordinal(n: number): string {
  const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${n}${suffix}`;
}

export default async function OverviewPage() {
  const db = await readDB();
  const service = tonightService(db);
  const forecasts = tonightForecasts(db);
  const briefing = buildBriefing(db);
  const plan = approvedPlanTotals(db);
  const patterns = detectWastePatterns(db, service.weekday);
  const pending = db.surplusRecords.filter((record) => record.safety.status === "pending");
  const waitingApproval = db.requests.filter((request) => request.status === "awaiting_approval");

  const recommendations = forecasts
    .filter((forecast) => forecast.gapPortions > 0)
    .sort((a, b) => b.avoidedCost - a.avoidedCost)
    .slice(0, 3)
    .map((forecast) => {
      const decision = latestDecision(db, forecast.dishId);
      return {
        dishId: forecast.dishId,
        dishName: forecast.dishName,
        habit: forecast.habit,
        recommended: forecast.recommended,
        predicted: forecast.predicted,
        confidence: forecast.confidence,
        avoidedKg: forecast.avoidedKg,
        avoidedCost: forecast.avoidedCost,
        reasons: forecast.reasons,
        decision: decision
          ? {
              action: decision.action === "approved" ? ("approved" as const) : ("rejected" as const),
              portions: decision.portions,
              actor: decision.actor,
            }
          : undefined,
      };
    });

  const recentRecords = [...db.surplusRecords]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 4);

  const activity = [...db.activity].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 7);
  const topPattern = patterns[0];

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>{fmtLongDate(service.date)} · {service.serviceType} service · demo business</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink sm:text-[38px]">
            {briefing.greeting}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            {service.expectedGuests} guests are booked tonight. The agent has a preparation plan, one open
            waste pattern and a surplus record waiting for human safety sign-off.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/app/predict">
            Review tonight&apos;s plan <ArrowRight size={14} />
          </ButtonLink>
          <ButtonLink href="/app/predict#simulator" variant="secondary">
            Open the simulator
          </ButtonLink>
        </div>
      </section>

      <DemoPath db={db} />

      <section className="overflow-hidden rounded-3xl bg-forest-900 text-ivory">
        <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.55fr_1fr] lg:p-10">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sage-300">
                Your FoodWise daily briefing
              </p>
              <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-sage-200">
                Generated from data
              </span>
            </div>
            <h2 className="mt-3 max-w-xl font-display text-2xl font-medium leading-snug tracking-[-0.01em] text-ivory sm:text-[28px]">
              {service.expectedGuests} guests. {forecasts.length} dishes. One plan that explains itself.
            </h2>
            <div className="mt-4 space-y-2.5 text-[13.5px] leading-relaxed text-sage-100/85">
              {briefing.paragraphs.map((paragraph, index) => (
                <p key={index} className={index === 0 ? "text-ivory" : undefined}>
                  {paragraph}
                </p>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {briefing.memoryNote ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-sage-100">
                  <BrainCircuit size={12} className="text-sage-300" /> {briefing.memoryNote}
                </span>
              ) : null}
              {briefing.actionNote ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-sage-100">
                  <ShieldAlert size={12} className="text-amber-soft" /> {briefing.actionNote}
                </span>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10">
            <div className="bg-forest-900 p-4">
              <p className="text-[10px] uppercase tracking-[0.14em] text-sage-300">Expected guests</p>
              <p className="mt-2 font-display text-3xl leading-none text-ivory">{service.expectedGuests}</p>
              <p className="mt-1 text-[11px] text-sage-100/70">{service.weekday} dinner · demo booking</p>
            </div>
            <div className="bg-forest-900 p-4">
              <p className="text-[10px] uppercase tracking-[0.14em] text-sage-300">Recommended prep</p>
              <p className="mt-2 font-display text-3xl leading-none text-ivory">
                {briefing.totals.recommended}
                <span className="ml-1 text-xs text-sage-100/70">portions</span>
              </p>
              <p className="mt-1 text-[11px] text-sage-100/70">habit would prep {briefing.totals.habit}</p>
            </div>
            <div className="bg-forest-900 p-4">
              <p className="text-[10px] uppercase tracking-[0.14em] text-sage-300">Surplus avoided</p>
              <p className="mt-2 font-display text-3xl leading-none text-ivory">
                {briefing.totals.avoidedKg.toFixed(1)}
                <span className="ml-1 text-xs text-sage-100/70">kg est.</span>
              </p>
              <p className="mt-1 text-[11px] text-sage-100/70">against current habits</p>
            </div>
            <div className="bg-forest-900 p-4">
              <p className="text-[10px] uppercase tracking-[0.14em] text-sage-300">Approved plan</p>
              <p className="mt-2 font-display text-3xl leading-none text-ivory">
                {plan.count}
                <span className="ml-1 text-xs text-sage-100/70">/ {plan.total}</span>
              </p>
              <p className="mt-1 text-[11px] text-sage-100/70">dishes changed by a human</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-6 py-3 text-[11px] text-sage-100/60 sm:px-8 lg:px-10">
          <span>
            Sources: {db.services.filter((s) => s.status === "completed").length} recorded services ·{" "}
            {db.surplusRecords.length} surplus records · demo reservations. Every output is simulated.
          </span>
          <Link href="/app/predict" className="inline-flex items-center gap-1 font-medium text-sage-200 hover:text-ivory">
            Examine the reasoning <ArrowUpRight size={12} />
          </Link>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Expected guests"
          value={service.expectedGuests}
          hint={`${service.weekday} buffet dinner · 19:00–22:00`}
          badge={<Badge tone="muted">Booked</Badge>}
        />
        <Stat
          label="Recommended preparation"
          value={briefing.totals.recommended}
          unit="portions"
          hint={`Current habit across six dishes: ${briefing.totals.habit} portions`}
          badge={<Badge tone="forest">Agent</Badge>}
        />
        <Stat
          label="Surplus avoided"
          value={briefing.totals.avoidedKg.toFixed(1)}
          unit="kg"
          hint={`${fmtAed(briefing.totals.avoidedCost)} estimated — if the plan is approved and holds`}
          badge={<Badge tone="amber">Estimated</Badge>}
        />
        <Stat
          label="Open actions"
          value={pending.length + waitingApproval.length}
          hint={
            pending.length + waitingApproval.length === 0
              ? "Nothing waiting on a human right now."
              : `${pending.length} surplus awaiting safety sign-off · ${waitingApproval.length} request awaiting approval`
          }
          badge={<Badge tone={pending.length > 0 ? "amber" : "sage"}>Human step</Badge>}
        />
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        <Card className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <Eyebrow>Priority recommendations</Eyebrow>
              <h2 className="mt-1 font-display text-xl font-medium text-ink">
                Approve, adjust or dismiss — the agent waits
              </h2>
            </div>
            <Link href="/app/predict" className="text-[11px] font-medium text-forest-700 hover:underline">
              Full plan →
            </Link>
          </div>
          <div className="mt-4">
            <RecommendationCards items={recommendations} />
          </div>
        </Card>

        <div className="space-y-5">
          {topPattern ? (
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <Eyebrow>Waste memory</Eyebrow>
                <Link href="/app/memory" className="text-[11px] font-medium text-forest-700 hover:underline">
                  Evidence →
                </Link>
              </div>
              <h3 className="mt-2 font-display text-xl font-medium leading-snug text-ink">
                {ordinal(topPattern.streak)} {topPattern.weekday} in a row:{" "}
                {topPattern.dishName.toLowerCase()}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                {topPattern.totalKg.toFixed(1)} kg recorded across{" "}
                {topPattern.evidence.map((item) => fmtDate(item.date)).join(", ")}.
                {topPattern.isTonight
                  ? " Tonight is another Friday — the same conditions are in place."
                  : ""}
              </p>
              <div className="mt-3 space-y-1.5">
                {topPattern.evidence.map((item) => (
                  <div key={item.recordId} className="flex items-center justify-between text-[11px]">
                    <span className="text-muted">
                      {fmtDate(item.date)} · {item.guests} guests
                    </span>
                    <span className="font-medium text-ink">
                      {item.excessKg.toFixed(1)} kg
                      <span className="ml-2 text-muted">
                        {item.prepared} prepared / {item.consumed} eaten
                      </span>
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-2 text-[11px] text-muted">
                <span className="w-20">Confidence</span>
                <Meter value={topPattern.confidence} className="flex-1" />
                <span className="w-8 text-right font-medium text-ink">{topPattern.confidence}%</span>
              </div>
            </Card>
          ) : null}

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <Eyebrow>Surplus activity</Eyebrow>
              <Link href="/app/surplus" className="text-[11px] font-medium text-forest-700 hover:underline">
                All records →
              </Link>
            </div>
            <ul className="mt-3 divide-y divide-line">
              {recentRecords.map((record) => {
                const request = db.requests.find((item) => item.id === record.requestId);
                const badge = request
                  ? { label: requestStatusMeta[request.status].short, tone: requestStatusMeta[request.status].tone }
                  : { label: safetyMeta[record.safety.status].label, tone: safetyMeta[record.safety.status].tone };
                return (
                  <li key={record.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div>
                      <p className="text-xs font-medium text-ink">
                        {record.qtyKg.toFixed(1)} kg {record.dishName.toLowerCase()}
                      </p>
                      <p className="text-[10px] text-muted">
                        {fmtDate(record.createdAt.slice(0, 10))} · {fmtTime(record.createdAt)} · {record.confirmedBy}
                      </p>
                    </div>
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        <AgentConsole />
        <Card className="p-5">
          <Eyebrow>Recent activity</Eyebrow>
          <h2 className="mt-1 font-display text-xl font-medium text-ink">One shared operational history</h2>
          <ol className="mt-4 space-y-3.5">
            {activity.map((item) => {
              const dot: Record<string, string> = {
                agent: "bg-forest-600",
                approval: "bg-amber-warn",
                surplus: "bg-sage-300",
                safety: "bg-forest-500",
                request: "bg-forest-700",
                partner: "bg-sage-300",
                learning: "bg-amber-warn",
              };
              return (
                <li key={item.id} className="flex gap-3">
                  <span className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", dot[item.kind])} />
                  <div>
                    <p className="text-xs leading-relaxed text-ink-soft">{item.text}</p>
                    <p className="mt-0.5 text-[10px] uppercase tracking-[0.08em] text-muted">
                      {item.kind} · {fmtDate(item.at.slice(0, 10))} {fmtTime(item.at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 rounded-xl border border-line bg-ivory/60 p-3 text-[11px] leading-relaxed text-muted">
            The agent, the kitchen team and the demo partner write to the same data store. That is why the
            briefings, approvals and partner updates never drift apart.
          </div>
        </Card>
      </div>
    </div>
  );
}
