import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { requirePageUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { DEMO_TODAY, fmtLongDate } from "@/lib/dates";
import { getOverview, weeklyBudgetStatus } from "@/lib/overview";
import { getSetupProgress, isCustomHotel } from "@/lib/onboarding";
import { fmtAed, fmtNum } from "@/lib/format";
import { Badge, ButtonLink, Card, DemoNote, Stat, buttonClass } from "@/components/ui";
import { BudgetExpenditureChart, ConsumptionChart, WasteTrendChart } from "@/components/charts";

export const dynamic = "force-dynamic";

const ALERT_TONE = { expired: "danger", shortage: "danger", low: "amber", expiring: "amber" } as const;
const PRIORITY_TONE = { high: "danger", medium: "amber", low: "sage" } as const;

export default async function OverviewPage() {
  const { hotel, user } = await requirePageUser();
  const db = await getDb();
  const o = getOverview(db, hotel);
  const weekly = weeklyBudgetStatus(db, hotel);
  const t = o.totals;
  const lastClosed = o.budgetChart[o.budgetChart.length - 2];
  const withinBudget = t.plannedCostToday <= t.budget;
  const firstName = user.name.split(" ")[0];
  const custom = isCustomHotel(hotel);
  const setup = getSetupProgress(db, hotel);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-700">
            {hotel.name} · {fmtLongDate(DEMO_TODAY)}
          </p>
          <h1 className="mt-1.5 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] text-ink sm:text-[34px]">
            Good day, {firstName}. Here is today&apos;s kitchen picture.
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            {hotel.scenario_note} Every figure below is computed live from this property&apos;s own menu, recipes,
            inventory, budgets and {o.historyDays} days of closed service history.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/app/planning" variant="primary" size="md">
            Optimize a menu
            <ArrowRight size={14} />
          </ButtonLink>
          <ButtonLink href="/app/assistant" variant="secondary" size="md">
            <Bot size={14} />
            Ask FoodWise AI
          </ButtonLink>
        </div>
      </div>

      {!setup.completedAt ? (
        <Link
          href="/app/setup"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-navy-700/20 bg-navy-50 px-4 py-3 text-sm text-navy-800 transition-colors hover:border-navy-700/45"
        >
          <span className="flex items-start gap-2.5">
            <ClipboardCheck size={16} className="mt-0.5 shrink-0 text-navy-700" />
            <span>
              <span className="font-semibold">Finish setting up {hotel.name}.</span>{" "}
              <span className="text-xs leading-relaxed text-ink-soft">
                {setup.ready
                  ? "Everything needed is in place — complete the guide to close these reminders."
                  : `Still to do: ${setup.missing.join("; ").toLowerCase()}.`}
              </span>
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-navy-700">
            Continue setup <ArrowUpRight size={13} />
          </span>
        </Link>
      ) : null}

      {custom ? (
        <DemoNote>
          This workspace belongs to {hotel.name}. Every menu, supplier, ingredient, recipe and service shown here is the
          data entered in Hotel setup ({fmtAed(hotel.daily_budget, 0)} daily budget · {(hotel.buffer_pct * 100).toFixed(0)}% safety
          buffer). Add more at any time from Settings → Hotel setup.
        </DemoNote>
      ) : (
        <DemoNote>
          All hotels, menus, suppliers, guests and history in this workspace are deterministic sample data generated for
          the demo ({fmtAed(hotel.daily_budget, 0)} daily budget · {(hotel.buffer_pct * 100).toFixed(0)}% safety buffer).
        </DemoNote>
      )}

      {o.openProposals > 0 ? (
        <Link
          href="/app/planning#proposals"
          className="flex items-center justify-between gap-3 rounded-2xl border border-amber-warn/25 bg-amber-soft px-4 py-3 text-sm text-amber-soft transition-colors hover:border-amber-warn/45"
        >
          <span className="flex items-center gap-2.5 font-medium text-ink">
            <ClipboardCheck size={16} className="text-amber-warn" />
            {o.openProposals} proposal{o.openProposals === 1 ? "" : "s"} awaiting your approval — nothing is applied until you decide.
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-warn">
            Review <ArrowUpRight size={13} />
          </span>
        </Link>
      ) : null}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Expected guests today"
          value={fmtNum(t.expectedGuests)}
          unit="guests"
          hint={`${o.meals.map((m) => `${m.mealType} ${m.expectedGuests}`).join(" · ")}`}
        />
        <Stat
          label="Total meals planned"
          value={fmtNum(t.plannedPortions)}
          unit="portions"
          hint="Saved meal plan across Breakfast, Lunch and Dinner"
        />
        <Stat
          label="Forecasted production"
          value={fmtNum(t.forecastProduction)}
          unit="portions"
          hint={`${fmtNum(t.forecastConsumption, 0)} portions expected to be consumed after the safety buffer`}
        />
        <Stat
          label="Expected surplus"
          value={fmtNum(t.expectedSurplus)}
          unit="portions"
          badge={<Badge tone={t.expectedSurplusPct > 8 ? "amber" : "ok"}>{t.expectedSurplusPct.toFixed(1)}% of production</Badge>}
          hint="Forecast production minus expected consumption"
        />
        <Stat
          label="Estimated waste cost"
          value={fmtAed(t.expectedWasteCost, 0)}
          hint="Expected surplus × this meal's historical discard share × recipe cost"
        />
        <Stat
          label="Daily food budget"
          value={fmtAed(t.budget, 0)}
          badge={<Badge tone={weekly.overBudget ? "danger" : "ok"}>{weekly.overBudget ? "Week over" : "Week on track"}</Badge>}
          hint={`Weekly budget ${fmtAed(weekly.budget, 0)} · projected ${fmtAed(weekly.total, 0)} (${weekly.overBudget ? `${Math.abs(weekly.variance).toFixed(0)} over` : `${weekly.variance.toFixed(0)} remaining`})`}
        />
        <Stat
          label="Planned / actual expenditure"
          value={fmtAed(t.plannedCostToday, 0)}
          unit="planned today"
          badge={
            <Badge tone={withinBudget ? "ok" : "danger"}>
              {withinBudget ? `${Math.abs(t.budgetVariancePct).toFixed(1)}% under budget` : `${t.budgetVariancePct.toFixed(1)}% over budget`}
            </Badge>
          }
          hint={
            lastClosed
              ? `Yesterday's actual spend ${fmtAed(lastClosed.expenditure, 0)} vs budget ${fmtAed(t.budget, 0)} (${lastClosed.expenditure > t.budget ? "over" : "under"})`
              : "No closed production days yet"
          }
        />
        <Stat
          label="Food efficiency"
          value={`${t.efficiency7dPct.toFixed(1)}%`}
          badge={<Badge tone={t.efficiency7dPct >= 85 ? "ok" : "amber"}>7-day actual</Badge>}
          hint={`Forecast for today ${t.efficiencyTodayPct.toFixed(1)}% · last 7 days: ${fmtNum(t.produced7d)} produced, ${fmtNum(t.consumed7d)} consumed, ${fmtNum(t.discarded7d)} discarded (${t.wastePct7d.toFixed(1)}%)`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Weekly consumption</p>
              <h2 className="mt-1 font-display text-xl font-medium text-ink">Produced vs consumed, last 7 closed days</h2>
            </div>
            <Badge tone="navy">Portions</Badge>
          </div>
          <div className="mt-4">
            <ConsumptionChart data={o.weekly} />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            The gap between produced and consumed is surplus. Discarded portions are the part of surplus that did not
            stay usable.
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Waste trends</p>
              <h2 className="mt-1 font-display text-xl font-medium text-ink">Surplus and discard rate, last 14 closed days</h2>
            </div>
            <Badge tone="amber">{t.wastePct7d.toFixed(1)}% 7-day waste</Badge>
          </div>
          <div className="mt-4">
            <WasteTrendChart data={o.wasteTrend} />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Surplus = production − consumption. Waste % = discarded ÷ production. Not all surplus is thrown away.
          </p>
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Budget vs expenditure</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Daily food budget against real spend, last 7 days and today&apos;s plan</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-navy-700" /> Today&apos;s plan</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-forest-600" /> Within budget</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-danger" /> Over budget</span>
          </div>
        </div>
        <div className="mt-4">
          <BudgetExpenditureChart data={o.budgetChart} />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl bg-ivory px-4 py-3 text-xs text-ink-soft sm:grid-cols-3">
          <p>
            <span className="font-semibold text-ink">This week ({weekly.weekStart.slice(8)}–{weekly.weekEnd.slice(8)}):</span>{" "}
            {fmtAed(weekly.actualCost, 0)} spent on {weekly.closedDays} closed days + {fmtAed(weekly.plannedCost, 0)} planned for {weekly.plannedDays} scheduled days
          </p>
          <p>
            <span className="font-semibold text-ink">Projected week total:</span> {fmtAed(weekly.total, 0)} of {fmtAed(weekly.budget, 0)} (
            {weekly.overBudget ? `${weekly.overPct.toFixed(1)}% over` : `${Math.abs(weekly.overPct).toFixed(1)}% under`})
          </p>
          <p className="flex items-center gap-1.5">
            {weekly.overBudget ? <TrendingUp size={13} className="text-danger" /> : <TrendingDown size={13} className="text-forest-600" />}
            <span className="font-semibold text-ink">{weekly.overBudget ? "Action recommended:" : "Status:"}</span>{" "}
            {weekly.overBudget ? "optimize a service or raise budget in Settings" : "spending is tracking within the weekly budget"}
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.15fr_1fr]">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 pt-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Meal performance</p>
              <h2 className="mt-1 font-display text-xl font-medium text-ink">How each service is doing today</h2>
            </div>
            <Link href="/app/forecasting" className="inline-flex items-center gap-1 text-xs font-semibold text-navy-700 hover:text-navy-600">
              Forecasts <ArrowUpRight size={13} />
            </Link>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Service</th>
                  <th className="px-3 py-2.5 font-semibold">Guests</th>
                  <th className="px-3 py-2.5 font-semibold">Plan vs forecast</th>
                  <th className="px-3 py-2.5 font-semibold">Efficiency (7d)</th>
                  <th className="px-3 py-2.5 font-semibold">Waste (7d)</th>
                  <th className="px-5 py-2.5 font-semibold">Top waste driver</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {o.meals.map((meal) => {
                  const perf = o.mealPerformance.find((p) => p.mealType === meal.mealType);
                  const gap = meal.plannedPortions - meal.recommendedProduction;
                  return (
                    <tr key={meal.mealType} className="align-top">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-ink">{meal.mealType}</p>
                        <p className="mt-0.5 text-[11px] text-muted">{fmtAed(meal.plannedCost, 0)} planned</p>
                      </td>
                      <td className="px-3 py-3 text-ink">{fmtNum(meal.expectedGuests)}</td>
                      <td className="px-3 py-3">
                        <p className="text-ink">
                          {fmtNum(meal.plannedPortions)} planned · {fmtNum(meal.recommendedProduction)} recommended
                        </p>
                        <p className={`mt-0.5 text-[11px] font-medium ${gap > 10 ? "text-danger" : gap < -10 ? "text-amber-warn" : "text-forest-600"}`}>
                          {gap > 10 ? `${gap} portions above forecast` : gap < -10 ? `${Math.abs(gap)} portions below forecast` : "Aligned with forecast"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-ink">{meal.efficiency7dPct.toFixed(1)}%</td>
                      <td className="px-3 py-3">
                        <Badge tone={meal.wastePct7d >= 15 ? "danger" : meal.wastePct7d >= 9 ? "amber" : "ok"}>{meal.wastePct7d.toFixed(1)}%</Badge>
                      </td>
                      <td className="px-5 py-3 text-[11px] leading-relaxed text-ink-soft">
                        {perf?.topRecipe ?? "—"}
                        {perf ? <span className="mt-0.5 block text-muted">Waste cost {fmtAed(perf.wasteCost, 0)} over 7 days</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Ingredient alerts</p>
                <h2 className="mt-1 font-display text-xl font-medium text-ink">Stock needing attention</h2>
              </div>
              <Link href="/app/inventory" className="inline-flex items-center gap-1 text-xs font-semibold text-navy-700 hover:text-navy-600">
                Inventory <ArrowUpRight size={13} />
              </Link>
            </div>
            {o.alerts.length === 0 ? (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-sage-50 px-3 py-2.5 text-xs text-ink-soft">
                <CheckCircle2 size={14} className="text-forest-600" /> No shortage, low-stock or expiry alerts for the planned menu.
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {o.alerts.map((alert) => (
                  <li key={alert.id} className="flex items-start justify-between gap-3 rounded-xl border border-line bg-ivory/70 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink">{alert.name}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{alert.detail}</p>
                    </div>
                    <Badge tone={ALERT_TONE[alert.type]} className="shrink-0 capitalize">
                      {alert.type === "low" ? "low stock" : alert.type}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">AI recommendations</p>
                <h2 className="mt-1 font-display text-xl font-medium text-ink">Where the next dirham is saved</h2>
              </div>
              <Sparkles size={16} className="text-navy-700" />
            </div>
            {o.recommendations.length === 0 ? (
              <p className="mt-4 text-xs text-muted">No operational issues stand out right now.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {o.recommendations.map((rec) => (
                  <li key={rec.id} className="rounded-xl border border-line bg-paper px-3.5 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs font-semibold leading-snug text-ink">{rec.title}</p>
                      <Badge tone={PRIORITY_TONE[rec.priority]} className="shrink-0 capitalize">{rec.priority}</Badge>
                    </div>
                    <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-ink-soft">{rec.detail}</p>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <span className="text-[11px] font-semibold text-navy-800">
                        {rec.impactAed !== null ? `Impact ≈ ${fmtAed(rec.impactAed, 0)}` : "Operational improvement"}
                      </span>
                      <Link href={rec.href} className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-700 hover:text-navy-600">
                        Open <ArrowUpRight size={12} />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/app/assistant" className={`${buttonClass("secondary", "sm")} mt-4 w-full`}>
              <Bot size={13} /> Ask the assistant about these numbers
            </Link>
          </Card>
        </div>
      </div>

      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-line bg-paper px-5 py-4 text-xs text-ink-soft sm:flex-row sm:items-center">
        <p className="flex items-start gap-2">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-warn" />
          FoodWise AI never changes a saved plan, inventory record or order on its own. Proposals are drafted for
          manager approval and every decision is recorded.
        </p>
        <Link href="/app/planning#proposals" className="inline-flex shrink-0 items-center gap-1 font-semibold text-navy-700 hover:text-navy-600">
          <CalendarClock size={13} /> Proposal history
        </Link>
      </div>
    </div>
  );
}
