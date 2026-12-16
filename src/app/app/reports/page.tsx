import { Download, FileText } from "lucide-react";
import { requirePageUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { buildReport } from "@/lib/reports";
import { fmtDate } from "@/lib/dates";
import { fmtAed, fmtNum, fmtQty, fmtTime } from "@/lib/format";
import { proposalStatusTone } from "@/lib/status";
import { Badge, Card, DemoNote, Stat, buttonClass } from "@/components/ui";
import { EfficiencyTrendChart } from "@/components/charts";

export const dynamic = "force-dynamic";

const EXPORTS = [
  { type: "daily", label: "Daily performance CSV" },
  { type: "waste", label: "Weekly waste CSV" },
  { type: "usage", label: "Ingredient usage CSV" },
  { type: "budget", label: "Budget performance CSV" },
  { type: "proposals", label: "Proposal history CSV" },
  { type: "agent", label: "AI activity CSV" },
] as const;

const KIND_LABEL: Record<string, string> = {
  budget_optimization: "Budget optimization",
  production_adjustment: "Production adjustment",
  procurement: "Procurement list",
  menu_change: "Menu change",
};

export default async function ReportsPage() {
  const { hotel } = await requirePageUser();
  const db = await getDb();
  const report = buildReport(db, hotel, 30);
  const t = report.totals;
  const budgetVariance = t.budget - t.expenditure;
  const usageTotal = report.ingredientUsage.reduce((sum, item) => sum + item.cost, 0);
  const topUsage = report.ingredientUsage.slice(0, 25);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-700">
            {fmtDate(report.from)} → {fmtDate(report.to)} · 30 closed days
          </p>
          <h1 className="mt-1.5 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] text-ink">Reports</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">
            Operational and financial reporting for {hotel.name}, computed from closed service history, recipe costs,
            budgets, proposals and assistant activity. Export any section as CSV for a spreadsheet.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {EXPORTS.map((item) => (
            <a key={item.type} href={`/api/export?type=${item.type}`} className={buttonClass("secondary", "sm")} download>
              <Download size={12} /> {item.label}
            </a>
          ))}
        </div>
      </div>

      <DemoNote>
        Reports cover the 30 closed days before the demo date (generated {report.generatedAt.slice(0, 10)} {fmtTime(report.generatedAt)} UTC).
        Exports are generated live from this property&apos;s database and require your session.
      </DemoNote>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Produced / consumed"
          value={`${fmtNum(t.produced)} / ${fmtNum(t.consumed)}`}
          unit="portions"
          hint={`${fmtNum(t.produced - t.consumed)} surplus · ${fmtNum(t.discarded)} discarded`}
        />
        <Stat
          label="Average waste rate"
          value={`${t.wastePct.toFixed(1)}%`}
          badge={<Badge tone={t.wastePct > 12 ? "danger" : t.wastePct > 8 ? "amber" : "ok"}>30-day actual</Badge>}
          hint={`Food efficiency ${t.efficiencyPct.toFixed(1)}% (consumed ÷ produced)`}
        />
        <Stat
          label="Food expenditure"
          value={fmtAed(t.expenditure, 0)}
          hint={`Actual cost of food produced over 30 days (${fmtAed(t.expenditure / 30, 0)} per day)`}
        />
        <Stat
          label="Budget performance"
          value={fmtAed(t.budget, 0)}
          badge={
            <Badge tone={budgetVariance >= 0 ? "ok" : "danger"}>
              {budgetVariance >= 0 ? `${fmtAed(budgetVariance, 0)} under budget` : `${fmtAed(Math.abs(budgetVariance), 0)} over budget`}
            </Badge>
          }
          hint="30-day budget vs actual food expenditure"
        />
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Food efficiency trend</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Efficiency and waste rate by closed service day</h2>
          </div>
          <Badge tone="navy">Last 30 days</Badge>
        </div>
        <div className="mt-4">
          <EfficiencyTrendChart data={report.daily.map((d) => ({ label: d.label, efficiencyPct: d.efficiencyPct, wastePct: d.wastePct }))} />
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          Efficiency = consumed ÷ produced. Waste rate = discarded ÷ produced. The gap between them is usable surplus
          that was not thrown away.
        </p>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 pt-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Daily food performance</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Every closed day, newest first</h2>
          </div>
          <FileText size={16} className="text-navy-700" />
        </div>
        <div className="mt-4 max-h-[460px] overflow-auto">
          <table className="w-full min-w-[940px] text-left text-xs">
            <thead className="sticky top-0 z-10 border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Date</th>
                <th className="px-3 py-2.5 font-semibold">Guests</th>
                <th className="px-3 py-2.5 font-semibold">Produced</th>
                <th className="px-3 py-2.5 font-semibold">Consumed</th>
                <th className="px-3 py-2.5 font-semibold">Surplus</th>
                <th className="px-3 py-2.5 font-semibold">Discarded</th>
                <th className="px-3 py-2.5 font-semibold">Usable surplus</th>
                <th className="px-3 py-2.5 font-semibold">Waste</th>
                <th className="px-3 py-2.5 font-semibold">Efficiency</th>
                <th className="px-3 py-2.5 font-semibold">Expenditure</th>
                <th className="px-5 py-2.5 font-semibold">Waste cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...report.daily].reverse().map((day) => (
                <tr key={day.date} className="align-top">
                  <td className="px-5 py-2.5">
                    <p className="font-medium text-ink">{day.label}</p>
                    <p className="mt-0.5 text-[10.5px] text-muted">{fmtDate(day.date)}</p>
                  </td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtNum(day.guests)}</td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtNum(day.produced)}</td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtNum(day.consumed)}</td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtNum(day.surplus)}</td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtNum(day.discarded)}</td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtNum(day.usableSurplus)}</td>
                  <td className="px-3 py-2.5">
                    <Badge tone={day.wastePct > 15 ? "danger" : day.wastePct > 9 ? "amber" : "ok"}>{day.wastePct.toFixed(1)}%</Badge>
                  </td>
                  <td className="px-3 py-2.5 text-ink-soft">{day.efficiencyPct.toFixed(1)}%</td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtAed(day.expenditure, 2)}</td>
                  <td className="px-5 py-2.5 text-ink-soft">{fmtAed(day.wasteCost, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="px-5 pt-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Weekly food waste</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Waste by calendar week</h2>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Week of</th>
                  <th className="px-3 py-2.5 font-semibold">Produced</th>
                  <th className="px-3 py-2.5 font-semibold">Consumed</th>
                  <th className="px-3 py-2.5 font-semibold">Surplus</th>
                  <th className="px-3 py-2.5 font-semibold">Discarded</th>
                  <th className="px-3 py-2.5 font-semibold">Waste %</th>
                  <th className="px-3 py-2.5 font-semibold">Waste cost</th>
                  <th className="px-5 py-2.5 font-semibold">Expenditure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.weeklyWaste.map((week) => (
                  <tr key={week.weekStart} className="align-top">
                    <td className="px-5 py-2.5">
                      <p className="font-medium text-ink">{week.label}</p>
                      <p className="mt-0.5 text-[10.5px] text-muted">{fmtDate(week.weekStart)}</p>
                    </td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtNum(week.produced)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtNum(week.consumed)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtNum(week.surplus)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtNum(week.discarded)}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={week.wastePct > 12 ? "danger" : week.wastePct > 8 ? "amber" : "ok"}>{week.wastePct.toFixed(1)}%</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtAed(week.wasteCost, 2)}</td>
                    <td className="px-5 py-2.5 text-ink-soft">{fmtAed(week.expenditure, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="px-5 pt-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Monthly expenditure</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Spend against budget by month</h2>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Month</th>
                  <th className="px-3 py-2.5 font-semibold">Closed days</th>
                  <th className="px-3 py-2.5 font-semibold">Produced</th>
                  <th className="px-3 py-2.5 font-semibold">Expenditure</th>
                  <th className="px-3 py-2.5 font-semibold">Budget</th>
                  <th className="px-5 py-2.5 font-semibold">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.monthly.map((month) => (
                  <tr key={month.month} className="align-top">
                    <td className="px-5 py-2.5 font-medium text-ink">{month.label}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{month.days}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtNum(month.produced)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtAed(month.expenditure, 2)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtAed(month.budget, 2)}</td>
                    <td className="px-5 py-2.5">
                      <Badge tone={month.variance <= 0 ? "ok" : "danger"}>
                        {month.variance <= 0 ? `${fmtAed(Math.abs(month.variance), 0)} under` : `${fmtAed(month.variance, 0)} over`} ({Math.abs(month.variancePct).toFixed(1)}%)
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-muted">
            Variance = expenditure − budget (prorated to the closed days in each month).
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="px-5 pt-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Ingredient usage</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Top 25 ingredients by cost, last 30 days</h2>
          </div>
          <div className="mt-4 max-h-[420px] overflow-auto">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead className="sticky top-0 z-10 border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Ingredient</th>
                  <th className="px-3 py-2.5 font-semibold">Quantity used</th>
                  <th className="px-3 py-2.5 font-semibold">Cost</th>
                  <th className="px-5 py-2.5 font-semibold">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {topUsage.map((item) => (
                  <tr key={item.name}>
                    <td className="px-5 py-2.5">
                      <p className="font-medium text-ink">{item.name}</p>
                      <p className="mt-0.5 text-[10.5px] text-muted">{item.category}</p>
                    </td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtQty(item.qty, item.unit)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtAed(item.cost, 2)}</td>
                    <td className="px-5 py-2.5 text-ink-soft">{item.sharePct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-5 py-3 text-[11px] text-muted">
            Total ingredient cost across {report.ingredientUsage.length} ingredients: {fmtAed(usageTotal, 2)}.
          </p>
        </Card>

        <Card className="overflow-hidden">
          <div className="px-5 pt-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Budget performance</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Weekly actual vs budget</h2>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Week of</th>
                  <th className="px-3 py-2.5 font-semibold">Closed days</th>
                  <th className="px-3 py-2.5 font-semibold">Budget</th>
                  <th className="px-3 py-2.5 font-semibold">Actual</th>
                  <th className="px-3 py-2.5 font-semibold">Variance</th>
                  <th className="px-5 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.budgetWeeks.map((week) => (
                  <tr key={week.weekStart} className="align-top">
                    <td className="px-5 py-2.5">
                      <p className="font-medium text-ink">{week.label}</p>
                      <p className="mt-0.5 text-[10.5px] text-muted">{fmtDate(week.weekStart)}</p>
                    </td>
                    <td className="px-3 py-2.5 text-ink-soft">{week.days}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtAed(week.budget, 2)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{fmtAed(week.actual, 2)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">
                      {week.variance <= 0 ? `−${fmtAed(Math.abs(week.variance), 2)}` : `+${fmtAed(week.variance, 2)}`}
                    </td>
                    <td className="px-5 py-2.5">
                      <Badge tone={week.variance <= 0 ? "ok" : "danger"}>
                        {week.variance <= 0 ? `${Math.abs(week.variancePct).toFixed(1)}% under` : `${week.variancePct.toFixed(1)}% over`}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-muted">
            Budgets are prorated to closed days: daily budget = weekly budget ÷ 7. Variance = actual − budget.
          </p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-5 pt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Proposal &amp; approval history</p>
          <h2 className="mt-1 font-display text-xl font-medium text-ink">Every drafted change and its decision record</h2>
        </div>
        {report.proposals.length === 0 ? (
          <p className="px-5 py-5 text-xs text-muted">No proposals have been drafted for this property yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[940px] text-left text-xs">
              <thead className="border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Drafted</th>
                  <th className="px-3 py-2.5 font-semibold">Kind</th>
                  <th className="px-3 py-2.5 font-semibold">Title</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Original</th>
                  <th className="px-3 py-2.5 font-semibold">Optimized</th>
                  <th className="px-3 py-2.5 font-semibold">Savings</th>
                  <th className="px-3 py-2.5 font-semibold">Decided by</th>
                  <th className="px-5 py-2.5 font-semibold">Decision note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.proposals.map((proposal) => (
                  <tr key={proposal.id} className="align-top">
                    <td className="px-5 py-2.5 text-ink-soft">
                      {fmtDate(proposal.created_at.slice(0, 10))}
                      <span className="mt-0.5 block text-[10.5px] text-muted">{fmtTime(proposal.created_at)} UTC</span>
                    </td>
                    <td className="px-3 py-2.5 text-ink-soft">{KIND_LABEL[proposal.kind] ?? proposal.kind}</td>
                    <td className="max-w-[280px] px-3 py-2.5 font-medium text-ink">{proposal.title}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={proposalStatusTone(proposal.status)} className="capitalize">
                        {proposal.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-ink-soft">{proposal.original_cost !== null ? fmtAed(proposal.original_cost, 2) : "—"}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{proposal.optimized_cost !== null ? fmtAed(proposal.optimized_cost, 2) : "—"}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{proposal.savings !== null && proposal.savings > 0 ? fmtAed(proposal.savings, 2) : "—"}</td>
                    <td className="px-3 py-2.5 text-ink-soft">
                      {proposal.decided_by ?? "—"}
                      {proposal.decided_at ? <span className="mt-0.5 block text-[10.5px] text-muted">{fmtDate(proposal.decided_at.slice(0, 10))}</span> : null}
                    </td>
                    <td className="max-w-[220px] px-5 py-2.5 text-[11px] leading-relaxed text-ink-soft">{proposal.decision_note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 pt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">AI recommendation &amp; assistant history</p>
          <h2 className="mt-1 font-display text-xl font-medium text-ink">Questions asked, tools used and answers given</h2>
        </div>
        {report.agentLogs.length === 0 ? (
          <p className="px-5 py-5 text-xs text-muted">No assistant questions have been logged for this property yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {report.agentLogs.map((log) => {
              let toolNames = "no tools";
              try {
                const parsed = JSON.parse(log.tools) as Array<{ name?: string }>;
                if (Array.isArray(parsed) && parsed.length > 0) toolNames = parsed.map((t) => t.name ?? "tool").join(", ");
              } catch {
                toolNames = log.tools;
              }
              return (
                <li key={log.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={log.mode === "live-ai" ? "ok" : "sage"}>{log.mode === "live-ai" ? "Live AI" : "Deterministic fallback"}</Badge>
                    <span className="text-[11px] text-muted">
                      {fmtDate(log.created_at.slice(0, 10))} {fmtTime(log.created_at)} UTC
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-ink">{log.question}</p>
                  <p className="mt-0.5 text-[10.5px] text-muted">Tools: {toolNames}</p>
                  <details className="mt-1.5">
                    <summary className="cursor-pointer text-[11px] font-medium text-navy-700">Show answer</summary>
                    <p className="mt-1.5 whitespace-pre-wrap rounded-xl bg-ivory px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">{log.answer}</p>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 pt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Audit trail</p>
          <h2 className="mt-1 font-display text-xl font-medium text-ink">Recent activity for {hotel.name}</h2>
        </div>
        {report.activity.length === 0 ? (
          <p className="px-5 py-5 text-xs text-muted">No recorded activity yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {report.activity.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 px-5 py-2.5 text-xs sm:flex-row sm:items-start sm:gap-3">
                <span className="shrink-0 font-mono text-[10.5px] text-muted sm:w-[150px]">
                  {fmtDate(row.at.slice(0, 10))} {fmtTime(row.at)} UTC
                </span>
                <Badge tone="outline" className="w-fit shrink-0 capitalize">
                  {row.kind}
                </Badge>
                <span className="leading-relaxed text-ink-soft">{row.text}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
