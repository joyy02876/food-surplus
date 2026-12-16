import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Info, Minus } from "lucide-react";
import { requirePageUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { DEMO_TODAY, addDays, fmtDate } from "@/lib/dates";
import { analyzeWaste, recentWasteEntries } from "@/lib/waste";
import { loadRecipes } from "@/lib/costing";
import { fmtAed, fmtNum } from "@/lib/format";
import { Badge, Card, DemoNote, Stat, cx } from "@/components/ui";
import { CategoryWasteBars } from "@/components/charts";
import { WasteForm, type WasteFormRecipe } from "@/components/waste-form";

export const dynamic = "force-dynamic";

const RANGE_OPTIONS = [7, 14, 30];
const FORM_DATES = [0, -1, -2, -3, -4, -5, -6].map((offset) => addDays(DEMO_TODAY, offset));

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function WastePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hotel } = await requirePageUser();
  const db = await getDb();
  const params = await searchParams;
  const parsedDays = Number(first(params.days));
  const days = RANGE_OPTIONS.includes(parsedDays) ? parsedDays : 7;

  const summary = analyzeWaste(db, hotel, days);
  const totals = summary.totals;
  const comparison = summary.comparison;
  const entries = recentWasteEntries(db, hotel.id, 10);

  const recipes = loadRecipes(db, hotel.id);
  const formRecipes: WasteFormRecipe[] = [...recipes.values()]
    .map((recipe) => ({ id: recipe.id, name: recipe.name, mealType: recipe.meal_type, costPerPortion: recipe.costPerPortion }))
    .sort((a, b) => a.mealType.localeCompare(b.mealType) || a.name.localeCompare(b.name));

  const costDeltaTone = comparison.changePct > 0 ? "text-danger" : comparison.changePct < 0 ? "text-forest-600" : "text-muted";
  const wasteDelta = comparison.currentWastePct - comparison.previousWastePct;
  const effDelta = comparison.currentEfficiencyPct - comparison.previousEfficiencyPct;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-700">
            Last {summary.days} closed days · {fmtDate(summary.fromDate)} → {fmtDate(summary.toDate)}
          </p>
          <h1 className="mt-1.5 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] text-ink">
            Waste Intelligence
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">
            See where surplus comes from, how much of it is actually discarded, and what it costs. Surplus is not the
            same as waste: leftovers that stay usable keep their value.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {RANGE_OPTIONS.map((option) => (
            <Link
              key={option}
              href={`/app/waste?days=${option}`}
              className={cx(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                option === days
                  ? "border-navy-800 bg-navy-900 text-paper"
                  : "border-line-strong bg-paper text-ink-soft hover:border-navy-600 hover:text-navy-700",
              )}
            >
              {option} days
            </Link>
          ))}
        </div>
      </div>

      <DemoNote>
        Computed live from {hotel.name}&apos;s closed service history ({fmtDate(summary.fromDate)} – {fmtDate(summary.toDate)})
        and this property&apos;s recipe costs. Manual records you add below enter the same history and refresh these
        figures.
      </DemoNote>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Portions produced"
          value={fmtNum(totals.produced)}
          hint={`${fmtNum(totals.consumed)} consumed across the ${summary.days}-day window`}
        />
        <Stat
          label="Surplus"
          value={fmtNum(totals.surplus)}
          unit="portions"
          badge={<Badge tone={totals.surplusPct > 15 ? "amber" : "ok"}>{totals.surplusPct.toFixed(1)}% of production</Badge>}
          hint="Produced − consumed. Includes usable leftovers that were not thrown away."
        />
        <Stat
          label="Discarded portions"
          value={fmtNum(totals.discarded)}
          unit="portions"
          badge={<Badge tone={totals.wastePct > 12 ? "danger" : totals.wastePct > 8 ? "amber" : "ok"}>{totals.wastePct.toFixed(1)}% waste rate</Badge>}
          hint="Waste rate = discarded ÷ produced"
        />
        <Stat
          label="Usable surplus"
          value={fmtNum(totals.usableSurplus)}
          unit="portions"
          badge={<Badge tone="sage">{fmtAed(totals.usableSurplusCost, 0)} value</Badge>}
          hint="Surplus − discarded. Not assumed to be wasted."
        />
        <Stat
          label="Food efficiency"
          value={`${totals.efficiencyPct.toFixed(1)}%`}
          badge={<Badge tone={totals.efficiencyPct >= 85 ? "ok" : "amber"}>consumed ÷ produced</Badge>}
          hint="Share of produced food that guests actually ate"
        />
        <Stat
          label="Wasted food cost"
          value={fmtAed(totals.discardCost, 2)}
          hint="Discarded portions × recipe cost per portion"
        />
        <Stat
          label="Surplus value"
          value={fmtAed(totals.surplusCost, 2)}
          hint="All surplus portions valued at recipe cost — usable and discarded"
        />
        <Stat
          label="Preventable waste"
          value={`${fmtNum(summary.preventable.portions)} portions`}
          badge={<Badge tone={summary.preventable.cost > 0 ? "amber" : "ok"}>{fmtAed(summary.preventable.cost, 0)}</Badge>}
          hint="Portions produced above forecast demand that ended up surplus"
        />
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Historical comparison</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">
              Last {summary.days} days vs the {summary.days} days before
            </h2>
          </div>
          <Info size={16} className="text-navy-700" />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-ivory/70 px-3.5 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Discard cost</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {fmtAed(comparison.currentDiscardCost, 2)}{" "}
              <span className="text-[11px] font-normal text-muted">vs {fmtAed(comparison.previousDiscardCost, 2)}</span>
            </p>
            <p className={cx("mt-1 flex items-center gap-1 text-[11px] font-semibold", costDeltaTone)}>
              {comparison.changePct > 0 ? <ArrowUpRight size={12} /> : comparison.changePct < 0 ? <ArrowDownRight size={12} /> : <Minus size={12} />}
              {comparison.changePct === 0 ? "No change" : `${Math.abs(comparison.changePct).toFixed(1)}% ${comparison.changePct > 0 ? "higher" : "lower"}`}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-ivory/70 px-3.5 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Waste rate</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {comparison.currentWastePct.toFixed(1)}%{" "}
              <span className="text-[11px] font-normal text-muted">vs {comparison.previousWastePct.toFixed(1)}%</span>
            </p>
            <p className={cx("mt-1 flex items-center gap-1 text-[11px] font-semibold", wasteDelta > 0 ? "text-danger" : wasteDelta < 0 ? "text-forest-600" : "text-muted")}>
              {wasteDelta > 0 ? <ArrowUpRight size={12} /> : wasteDelta < 0 ? <ArrowDownRight size={12} /> : <Minus size={12} />}
              {wasteDelta === 0 ? "No change" : `${Math.abs(wasteDelta).toFixed(1)} pts ${wasteDelta > 0 ? "higher" : "lower"}`}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-ivory/70 px-3.5 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Food efficiency</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {comparison.currentEfficiencyPct.toFixed(1)}%{" "}
              <span className="text-[11px] font-normal text-muted">vs {comparison.previousEfficiencyPct.toFixed(1)}%</span>
            </p>
            <p className={cx("mt-1 flex items-center gap-1 text-[11px] font-semibold", effDelta > 0 ? "text-forest-600" : effDelta < 0 ? "text-danger" : "text-muted")}>
              {effDelta > 0 ? <ArrowUpRight size={12} /> : effDelta < 0 ? <ArrowDownRight size={12} /> : <Minus size={12} />}
              {effDelta === 0 ? "No change" : `${Math.abs(effDelta).toFixed(1)} pts ${effDelta > 0 ? "better" : "worse"}`}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Cost by category</p>
              <h2 className="mt-1 font-display text-xl font-medium text-ink">Which ingredient categories drive wasted value</h2>
            </div>
            <Badge tone="amber">{fmtAed(totals.discardCost, 0)} discarded</Badge>
          </div>
          <div className="mt-4">
            {summary.categoryWaste.length > 0 ? (
              <CategoryWasteBars data={summary.categoryWaste.map((c) => ({ category: c.category, cost: c.cost, sharePct: c.sharePct }))} />
            ) : (
              <p className="text-xs text-muted">No discarded cost recorded in this window.</p>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Discarded portions are traced through each recipe to its ingredients and valued at current unit prices.
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Recurring patterns</p>
              <h2 className="mt-1 font-display text-xl font-medium text-ink">Where waste repeats</h2>
            </div>
            <Badge tone="navy">Pattern analysis</Badge>
          </div>
          {summary.patterns.length === 0 ? (
            <p className="mt-4 text-xs text-muted">No recurring pattern stands out in this window.</p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {summary.patterns.map((pattern, index) => (
                <li key={index} className="rounded-xl border border-line bg-ivory/70 px-3.5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs font-semibold leading-snug text-ink">{pattern.label}</p>
                    <Badge tone={pattern.wastePct > 15 ? "danger" : pattern.wastePct > 9 ? "amber" : "sage"} className="shrink-0">
                      {pattern.wastePct.toFixed(1)}% waste
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">{pattern.detail}</p>
                  <p className="mt-1.5 text-[11px] text-muted">
                    Surplus {pattern.surplusPct.toFixed(1)}% of production · discarded cost {fmtAed(pattern.discardCost, 2)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Highest-waste dishes</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Dish-level surplus and discard, last {summary.days} closed days</h2>
          </div>
          <Badge tone="amber">{summary.topWasteRecipes.length} dishes with surplus</Badge>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Dish</th>
                <th className="px-3 py-2.5 font-semibold">Meal</th>
                <th className="px-3 py-2.5 font-semibold">Produced</th>
                <th className="px-3 py-2.5 font-semibold">Consumed</th>
                <th className="px-3 py-2.5 font-semibold">Surplus</th>
                <th className="px-3 py-2.5 font-semibold">Discarded</th>
                <th className="px-3 py-2.5 font-semibold">Waste rate</th>
                <th className="px-3 py-2.5 font-semibold">Discard cost</th>
                <th className="px-5 py-2.5 font-semibold">Preventable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {summary.topWasteRecipes.map((row) => (
                <tr key={`${row.mealType}-${row.recipeId}`} className="align-top">
                  <td className="px-5 py-3">
                    <p className="font-medium text-ink">{row.name}</p>
                    <p className="mt-0.5 text-[10.5px] text-muted">
                      {fmtAed(row.costPerPortion, 2)}/portion · {row.services} services
                    </p>
                  </td>
                  <td className="px-3 py-3 text-ink-soft">{row.mealType}</td>
                  <td className="px-3 py-3 text-ink-soft">{fmtNum(row.produced)}</td>
                  <td className="px-3 py-3 text-ink-soft">{fmtNum(row.consumed)}</td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-ink">{fmtNum(row.surplus)}</p>
                    <p className="mt-0.5 text-[10.5px] text-muted">{row.surplusPct.toFixed(1)}% of production</p>
                  </td>
                  <td className="px-3 py-3 text-ink-soft">{fmtNum(row.discarded)}</td>
                  <td className="px-3 py-3">
                    <Badge tone={row.wastePct > 15 ? "danger" : row.wastePct > 9 ? "amber" : "sage"}>{row.wastePct.toFixed(1)}%</Badge>
                  </td>
                  <td className="px-3 py-3 font-medium text-ink">{fmtAed(row.discardCost, 2)}</td>
                  <td className="px-5 py-3">
                    <p className="text-ink-soft">{fmtNum(row.preventablePortions)} portions</p>
                    <p className="mt-0.5 text-[10.5px] text-muted">{fmtAed(row.preventableCost, 2)}</p>
                  </td>
                </tr>
              ))}
              {summary.topWasteRecipes.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-6 text-center text-muted">
                    No surplus recorded in this window.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-muted">
          <span className="font-semibold text-ink">How each figure is defined:</span> surplus = produced − consumed ·
          surplus % = surplus ÷ produced · waste rate = discarded ÷ produced · discard cost = discarded × recipe cost
          per portion · preventable = portions above forecast demand that still ended up as surplus.
        </p>
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Recommended production adjustments</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Average portions per service: current vs safer level</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-soft">
              Derived from the same dish windows above. To apply any of these, draft a production adjustment proposal —
              it changes the saved plan only after manager approval.
            </p>
          </div>
          <Link href="/app/forecasting" className="text-xs font-semibold text-navy-700 underline underline-offset-2 hover:text-navy-600">
            Open forecasts
          </Link>
        </div>
        {summary.adjustments.length === 0 ? (
          <p className="mt-4 text-xs text-muted">No dish is averaging enough surplus to recommend a change in this window.</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {summary.adjustments.map((adj) => (
              <div key={`${adj.mealType}-${adj.recipeId}`} className="rounded-xl border border-line bg-ivory/70 px-3.5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-ink">{adj.name}</p>
                    <p className="mt-0.5 text-[10.5px] text-muted">{adj.mealType}</p>
                  </div>
                  <Badge tone={adj.toAvg < adj.fromAvg ? "sage" : "amber"} className="shrink-0">
                    {adj.fromAvg.toFixed(0)} → {adj.toAvg.toFixed(0)} avg
                  </Badge>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">{adj.note}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Record actual service data</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Log produced, consumed and discarded portions</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-soft">
              Enter real or test numbers for one dish on one service. Surplus, waste rate and cost are calculated from
              the recipe cost and saved to this property&apos;s history immediately — and appear in Waste Intelligence
              and Reports.
            </p>
          </div>
          <Badge tone="navy">Writes to history</Badge>
        </div>
        <div className="mt-4">
          <WasteForm dates={FORM_DATES} recipes={formRecipes} defaultDate={DEMO_TODAY} />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 pt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Recent manual records</p>
          <h2 className="mt-1 font-display text-xl font-medium text-ink">Service entries logged from this workspace</h2>
        </div>
        {entries.length === 0 ? (
          <p className="px-5 py-5 text-xs text-muted">
            No manual service entries yet. Records you add above appear here and in the history used by Waste
            Intelligence and Reports.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Date</th>
                  <th className="px-3 py-2.5 font-semibold">Meal</th>
                  <th className="px-3 py-2.5 font-semibold">Dish</th>
                  <th className="px-3 py-2.5 font-semibold">Produced</th>
                  <th className="px-3 py-2.5 font-semibold">Consumed</th>
                  <th className="px-3 py-2.5 font-semibold">Discarded</th>
                  <th className="px-3 py-2.5 font-semibold">Waste</th>
                  <th className="px-5 py-2.5 font-semibold">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {entries.map((entry) => {
                  const surplus = entry.produced - entry.consumed;
                  const wastePct = entry.produced > 0 ? (entry.discarded / entry.produced) * 100 : 0;
                  return (
                    <tr key={entry.id} className="align-top">
                      <td className="px-5 py-2.5 text-ink">{fmtDate(entry.date)}</td>
                      <td className="px-3 py-2.5 text-ink-soft">{entry.meal_type}</td>
                      <td className="px-3 py-2.5 font-medium text-ink">{entry.recipe_name}</td>
                      <td className="px-3 py-2.5 text-ink-soft">{fmtNum(entry.produced)}</td>
                      <td className="px-3 py-2.5 text-ink-soft">{fmtNum(entry.consumed)}</td>
                      <td className="px-3 py-2.5 text-ink-soft">
                        {fmtNum(entry.discarded)}
                        <span className="mt-0.5 block text-[10.5px] text-muted">surplus {fmtNum(surplus)}</span>
                      </td>
                      <td className="px-3 py-2.5 text-ink-soft">{wastePct.toFixed(1)}%</td>
                      <td className="max-w-[260px] px-5 py-2.5 text-[11px] leading-relaxed text-ink-soft">{entry.note ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
