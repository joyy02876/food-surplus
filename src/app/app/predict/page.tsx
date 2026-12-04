import { readDB } from "@/lib/store";
import { latestDecision, tonightForecasts, tonightService } from "@/lib/plans";
import { approvedPlanTotals } from "@/lib/plans";
import { ingredientNeeds, summarizeForecasts } from "@/lib/forecast";
import { detectWastePatterns } from "@/lib/memory";
import { fmtAed, fmtLongDate } from "@/lib/format";
import { Badge, Card, Eyebrow, Meter, Stat, buttonClass, cx } from "@/components/ui";
import { ApproveAllButton } from "@/components/approve-all";
import { Simulator } from "@/components/simulator";
import type { Weekday } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PredictPage({
  searchParams,
}: {
  searchParams: Promise<{ dish?: string }>;
}) {
  const { dish: focusDish } = await searchParams;
  const db = await readDB();
  const service = tonightService(db);
  const forecasts = tonightForecasts(db);
  const totals = summarizeForecasts(forecasts);
  const plan = approvedPlanTotals(db);
  const patterns = detectWastePatterns(db, service.weekday);

  const rows = forecasts.map((forecast) => {
    const decision = latestDecision(db, forecast.dishId);
    const pattern = patterns.find((item) => item.dishId === forecast.dishId);
    return {
      forecast,
      decision,
      pattern,
      portions:
        decision?.action === "approved" && decision.portions
          ? decision.portions
          : forecast.recommended,
    };
  });

  const needs = ingredientNeeds(
    db.dishes,
    Object.fromEntries(rows.map((row) => [row.forecast.dishId, row.portions])),
    db.ingredients,
  );
  const ingredientCost = needs.reduce((sum, need) => sum + need.cost, 0);

  const pendingApproval = rows.filter((row) => row.decision?.action !== "approved");
  const allApproved = pendingApproval.length === 0;
  const approvedRows = rows.filter((row) => row.decision?.action === "approved");

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>AI predictions · {fmtLongDate(service.date)}</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink sm:text-[36px]">
            Tonight&apos;s preparation plan
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            {service.expectedGuests} guests are booked for the {service.weekday.toLowerCase()} buffet
            dinner. Recommendations are computed from {forecasts[0]?.sampleSize ?? 0} comparable services,
            with a 6% replenishment buffer. A manager approves every change.
          </p>
        </div>
        <ApproveAllButton
          dishes={pendingApproval.map((row) => ({
            dishId: row.forecast.dishId,
            dishName: row.forecast.dishName,
            portions: row.forecast.recommended,
          }))}
        />
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Current habit"
          value={totals.habitPortions}
          unit="portions"
          hint="What the kitchen would prepare without FoodWise tonight."
          badge={<Badge tone="muted">Baseline</Badge>}
        />
        <Stat
          label="Recommended plan"
          value={summarizeForecasts(forecasts).portions}
          unit="portions"
          hint={`Approved plan so far: ${plan.portions} portions across ${plan.count} dishes.`}
          badge={<Badge tone="forest">Agent</Badge>}
        />
        <Stat
          label="Est. cost avoided"
          value={fmtAed(totals.avoidedCost)}
          hint="If every recommendation is approved. Estimated from demo portion costs."
          badge={<Badge tone="amber">Estimated</Badge>}
        />
        <Stat
          label="Approval status"
          value={`${approvedRows.length}/${rows.length}`}
          hint="Human sign-off is required before the kitchen plan changes."
          badge={<Badge tone={allApproved ? "ok" : "amber"}>{allApproved ? "Approved" : "Waiting"}</Badge>}
        />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div>
            <Eyebrow>Dish-by-dish</Eyebrow>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">
              What to prepare, and why
            </h2>
          </div>
          <p className="text-[11px] text-muted">
            Confidence reflects sample size and consistency — never a guarantee.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[10px] uppercase tracking-[0.12em] text-muted">
                <th className="px-5 py-3 font-semibold">Dish</th>
                <th className="px-3 py-3 text-right font-semibold">Predicted</th>
                <th className="px-3 py-3 text-right font-semibold">Current habit</th>
                <th className="px-3 py-3 text-right font-semibold">FoodWise plan</th>
                <th className="px-3 py-3 font-semibold">Confidence</th>
                <th className="px-5 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ forecast, decision, pattern, portions }) => (
                <tr
                  key={forecast.dishId}
                  className={cx(
                    "border-b border-line/70 last:border-0",
                    decision?.action === "approved" && "bg-sage-50/60",
                    focusDish === forecast.dishId && "bg-sage-100/60",
                  )}
                >
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{forecast.dishName}</span>
                      <span className="text-[10px] uppercase tracking-[0.1em] text-muted">
                        {forecast.category}
                      </span>
                      {pattern ? (
                        <Badge tone={pattern.isTonight ? "amber" : "sage"}>
                          {pattern.streak}× {pattern.weekday} surplus
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {forecast.rate.toFixed(2)} portions/guest · {forecast.sampleSize} services ·{" "}
                      {forecast.sameWeekdayCount} on {service.weekday}
                    </p>
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums text-ink-soft">
                    {forecast.predicted}
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums text-ink-soft">{forecast.habit}</td>
                  <td className="px-3 py-3.5 text-right">
                    <span className="font-semibold tabular-nums text-forest-800">{portions}</span>
                    {forecast.gapPortions > 0 ? (
                      <span className="block text-[10px] text-muted">−{forecast.gapPortions} vs habit</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="flex items-center gap-2">
                      <Meter value={forecast.confidence} className="w-16" />
                      <span className="text-xs tabular-nums text-ink-soft">{forecast.confidence}%</span>
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    {decision?.action === "approved" ? (
                      <Badge tone="ok">Approved · {decision.portions}</Badge>
                    ) : decision?.action === "rejected" ? (
                      <Badge tone="muted">Dismissed</Badge>
                    ) : (
                      <Badge tone="amber">Awaiting approval</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-ivory/50 px-5 py-3 text-[11px] text-muted">
          <span>
            Recommended total: <span className="font-medium text-ink">{totals.portions} portions</span> · habit{" "}
            {totals.habitPortions} · average confidence {totals.avgConfidence}%
          </span>
          <span className="inline-flex items-center gap-1">
            <a href="#simulator" className={cx(buttonClass("ghost", "sm"), "px-2")}>
              Test a different attendance ↓
            </a>
          </span>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card className="p-5" id="simulator">
          <Simulator
            dishes={db.dishes}
            ingredients={db.ingredients}
            services={db.services}
            date={service.date}
            weekday={service.weekday as Weekday}
            serviceType={service.serviceType}
            expectedGuests={service.expectedGuests}
            focusDish={focusDish}
          />
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <Eyebrow>Tonight&apos;s ingredient needs</Eyebrow>
              <Badge tone="outline">{fmtAed(ingredientCost)} est.</Badge>
            </div>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">
              At the {allApproved ? "approved" : "recommended"} plan
            </h2>
            <ul className="mt-3 divide-y divide-line">
              {needs.map((need) => (
                <li key={need.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-ink">{need.name}</p>
                    <p className="text-[10px] text-muted">
                      stock {need.stock} {need.unit} · {fmtAed(need.cost)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-ink">
                      {need.qty} {need.unit}
                    </span>
                    {need.shortfall > 0 ? (
                      <Badge tone="amber">
                        buy {need.shortfall} {need.unit}
                      </Badge>
                    ) : (
                      <Badge tone="sage">covered</Badge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              Recipe quantities per portion × planned portions. Inventory is demo stock; shortfalls become
              purchase suggestions, not automatic orders.
            </p>
          </Card>

          <Card className="p-5">
            <Eyebrow>Human oversight</Eyebrow>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">What the agent will not do</h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-soft">
              <li className="flex gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-sage-300" />
                Change kitchen records without a manager&apos;s approval.
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-sage-300" />
                Certify that food is safe — a qualified person signs off every surplus record.
              </li>
              <li className="flex gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-sage-300" />
                Invent quantities or prices: all numbers come from deterministic calculations.
              </li>
            </ul>
            <p className="mt-3 rounded-lg border border-line bg-ivory/60 px-3 py-2 text-[11px] text-muted">
              Recommendation explanations are stored with every approval, so you can audit why a quantity
              was accepted.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
