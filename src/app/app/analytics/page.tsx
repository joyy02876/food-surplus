import { readDB } from "@/lib/store";
import { impactSummary } from "@/lib/impact";
import { fmtAed, fmtKg, fmtLongDate, fmtNum } from "@/lib/format";
import { todayISO } from "@/lib/clock";
import { Badge, Card, Eyebrow, Meter, Stat } from "@/components/ui";
import { PrepConsumedChart, SurplusBars } from "@/components/charts";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const db = await readDB();
  const impact = impactSummary(db);

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Analytics & impact · {fmtLongDate(todayISO())}</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink sm:text-[36px]">
            Proof, not promises
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            Every figure is computed deterministically from the stored service history. Where input data is
            simulated, it is labeled. No number here is invented at display time.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="sage">{impact.servicesUsed} completed services</Badge>
          <Badge tone="forest">{impact.closedRequests} closed requests</Badge>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_2fr]">
        <div className="rounded-2xl bg-forest-950 p-6 text-ivory shadow-card">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ivory/50">
            FoodWise impact score
          </p>
          <p className="mt-3 font-display text-[64px] font-medium leading-none tracking-tight">
            {impact.score}
            <span className="ml-1 text-xl text-ivory/40">/100</span>
          </p>
          <p className="mt-3 text-[11px] leading-relaxed text-ivory/60">
            Weighted composite of preparation accuracy, surplus intensity, redistribution completion and
            recording consistency. Estimated from demo history — not a certified sustainability rating.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-ivory/10 pt-4 text-[11px] text-ivory/60">
            <div>
              <p className="font-mono text-lg text-ivory">{fmtKg(impact.preparedKg)}</p>
              <p>prepared</p>
            </div>
            <div>
              <p className="font-mono text-lg text-ivory">{fmtKg(impact.surplusKg)}</p>
              <p>surplus recorded</p>
            </div>
            <div>
              <p className="font-mono text-lg text-ivory">{fmtKg(impact.redistributedKg)}</p>
              <p>redistributed</p>
            </div>
            <div>
              <p className="font-mono text-lg text-ivory">{Math.round(impact.prepAccuracy * 100)}%</p>
              <p>prep accuracy</p>
            </div>
          </div>
        </div>

        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-medium text-ink">Score components</h2>
            <span className="text-[11px] text-muted">Deterministic · weights fixed</span>
          </div>
          <ul className="mt-4 space-y-4">
            {impact.components.map((component) => (
              <li key={component.key}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[12px] font-medium text-ink">
                    {component.label}{" "}
                    <span className="font-normal text-muted">· weight {Math.round(component.weight * 100)}%</span>
                  </p>
                  <span className="font-mono text-[12px] text-forest-700">{component.score}</span>
                </div>
                <Meter value={component.score} tone={component.score >= 70 ? "forest" : "amber"} className="mt-1.5" />
                <p className="mt-1 text-[10px] leading-relaxed text-muted">{component.detail}</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-lg border border-line bg-ivory/60 px-3 py-2 font-mono text-[10px] leading-relaxed text-muted">
            score = 0.35·accuracy + 0.30·surplus + 0.20·completion + 0.15·recording
          </p>
        </Card>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Approved plan (tonight)" value={fmtNum(impact.approved.total)} unit="portions" hint={`${impact.approved.count} dishes approved`} />
        <Stat label="Surplus avoided (approved)" value={fmtKg(impact.approved.avoidedKg)} hint="measured against habit" />
        <Stat label="Cost avoided (estimate)" value={fmtAed(impact.approved.avoidedCost)} hint="ingredient cost × portions" />
        <Stat
          label="Request completion"
          value={`${Math.round(impact.completionRate * 100)}%`}
          hint={`${impact.completedRequests} of ${impact.closedRequests} closed requests`}
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-medium text-ink">Prepared vs consumed</h2>
            <span className="text-[11px] text-muted">Last {impact.weekly.length} services · portions</span>
          </div>
          <div className="mt-3">
            <PrepConsumedChart data={impact.weekly} />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            The gap between the lines is the overproduction FoodWise is designed to shrink. Consumed figures are
            measured during service; prepared figures come from approved kitchen plans.
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-medium text-ink">Surplus by dish</h2>
            <span className="text-[11px] text-muted">All recorded surplus · kg</span>
          </div>
          <div className="mt-3">
            <SurplusBars data={impact.surplusByDish.map((dish) => ({ name: dish.dishName, kg: dish.kg }))} />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Saffron rice and roasted vegetables dominate. That is exactly what the waste memory uses to flag
            recurring patterns instead of reacting dish-by-dish.
          </p>
        </Card>
      </section>

      <section className="rounded-2xl border border-line bg-ivory/60 p-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
          Transparency legend
        </h2>
        <div className="mt-2 grid gap-3 text-[11px] leading-relaxed text-ink-soft sm:grid-cols-3">
          <p>
            <span className="mr-1 rounded border border-line bg-paper px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em]">
              Measured
            </span>
            Weights and consumed portions entered by staff during the demo.
          </p>
          <p>
            <span className="mr-1 rounded border border-line bg-paper px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em]">
              Estimated
            </span>
            Forecasts, avoided cost and the impact score — deterministic formulas over stored data.
          </p>
          <p>
            <span className="mr-1 rounded border border-line bg-paper px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em]">
              Simulated
            </span>
            Photo analysis and the agent reasoning trace. Clearly labeled demo stand-ins for production AI.
          </p>
        </div>
      </section>
    </div>
  );
}
