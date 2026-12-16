import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarDays, CheckCircle2, Info, Minus } from "lucide-react";
import { requirePageUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { DEMO_TODAY, MEALS, addDays, fmtDate, fmtLongDate, isIsoDate, parseMeal, weekdayName } from "@/lib/dates";
import { forecastService } from "@/lib/forecast";
import { loadRecipes, roundMoney } from "@/lib/costing";
import { confidenceLabel } from "@/lib/status";
import { fmtAed, fmtNum } from "@/lib/format";
import { Badge, Card, DemoNote, Stat, buttonClass, inputClass, labelClass } from "@/components/ui";
import { CreateAdjustmentButton } from "@/components/create-proposal-buttons";

export const dynamic = "force-dynamic";

const DATE_OPTIONS = [0, 1, 2, 3].map((offset) => addDays(DEMO_TODAY, offset));
const BUFFER_OPTIONS = [0, 0.03, 0.06, 0.09, 0.12];

function dateLabel(date: string): string {
  if (date === DEMO_TODAY) return "Today";
  if (date === addDays(DEMO_TODAY, 1)) return "Tomorrow";
  return weekdayName(date);
}

export default async function ForecastingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hotel } = await requirePageUser();
  const sp = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

  const dateRaw = first(sp.date) ?? "";
  const date = isIsoDate(dateRaw) && dateRaw >= DEMO_TODAY && dateRaw <= addDays(DEMO_TODAY, 30) ? dateRaw : addDays(DEMO_TODAY, 1);
  const meal = parseMeal(first(sp.meal)) ?? "Breakfast";
  const guestsRaw = first(sp.guests) ?? "";
  const guestsNum = guestsRaw.trim() !== "" && Number.isFinite(Number(guestsRaw)) ? Math.round(Number(guestsRaw)) : null;
  const guests = guestsNum !== null && guestsNum >= 1 && guestsNum <= 20000 ? guestsNum : null;
  const bufferRaw = first(sp.buffer) ?? "";
  const bufferPct = bufferRaw.trim() !== "" && Number.isFinite(Number(bufferRaw)) && Number(bufferRaw) >= 0 && Number(bufferRaw) <= 0.5 ? Number(bufferRaw) : null;

  const db = await getDb();
  const f = forecastService(db, hotel, date, meal, {
    ...(guests !== null ? { expectedGuests: guests } : {}),
    ...(bufferPct !== null ? { bufferPct } : {}),
  });
  const recipes = loadRecipes(db, hotel.id);
  const planRows = db
    .prepare("SELECT recipe_id, portions FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .all(hotel.id, date, meal) as unknown as Array<{ recipe_id: string; portions: number }>;
  const planMap = new Map(planRows.map((row) => [row.recipe_id, row.portions]));
  const plannedPortions = planRows.reduce((sum, row) => sum + row.portions, 0);
  const plannedCost = roundMoney(planRows.reduce((sum, row) => sum + row.portions * (recipes.get(row.recipe_id)?.costPerPortion ?? 0), 0));
  const conf = confidenceLabel(f.confidence);
  const gap = plannedPortions - f.recommendedProduction;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-700">Demand forecasting</p>
        <h1 className="mt-1.5 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] text-ink sm:text-[34px]">
          How much will guests actually eat?
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">
          A transparent weighted-history model: recent closed services of the same meal count most, same-weekday
          services refine the rate, and the safety buffer is applied on top of forecast consumption. Every input is
          shown — nothing is a black box.
        </p>
      </div>

      <Card className="p-5">
        <form method="get" action="/app/forecasting" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <div>
            <label className={labelClass} htmlFor="f-date">Service date</label>
            <select id="f-date" name="date" defaultValue={date} className={inputClass}>
              {DATE_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {dateLabel(d)} · {fmtDate(d)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="f-meal">Meal</label>
            <select id="f-meal" name="meal" defaultValue={meal} className={inputClass}>
              {MEALS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="f-guests">Expected guests (optional)</label>
            <input
              id="f-guests"
              name="guests"
              type="number"
              min={1}
              max={20000}
              inputMode="numeric"
              defaultValue={guests ?? ""}
              placeholder="Estimate from history"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="f-buffer">Safety buffer</label>
            <select id="f-buffer" name="buffer" defaultValue={String(bufferPct ?? hotel.buffer_pct)} className={inputClass}>
              {[...new Set([...BUFFER_OPTIONS, hotel.buffer_pct])].sort((a, b) => a - b).map((b) => (
                <option key={b} value={b}>
                  {(b * 100).toFixed(0)}%{Math.abs(b - hotel.buffer_pct) < 0.0001 ? " (hotel default)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <button type="submit" className={`${buttonClass("primary")} w-full`}>
              <CalendarDays size={15} /> Run forecast
            </button>
          </div>
        </form>
        {guests !== null ? (
          <p className="mt-3 text-[11px] text-muted">
            Guest count supplied as input ({fmtNum(guests)}). Clear the field to let the model estimate guests from same-weekday history.
          </p>
        ) : null}
      </Card>

      <DemoNote>
        Forecast for {meal.toLowerCase()} on {fmtLongDate(date)} uses closed services before this date; today and future
        dates are never used as history.
      </DemoNote>

      {f.insufficientData ? (
        <Card className="border-amber-warn/25 bg-amber-soft/60 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-warn" />
            <div>
              <h2 className="font-display text-xl font-medium text-ink">Not enough history to forecast this service</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{f.warnings.join(" ")}</p>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                FoodWise AI does not invent a production number when history is missing. Pick another date or meal with
                at least two closed services.
              </p>
            </div>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
            <Stat
              label="Forecast consumption"
              value={fmtNum(f.forecastConsumption, 0)}
              unit="portions"
              hint={`${fmtNum(f.expectedGuests)} expected guests × ${f.ratePerGuest.toFixed(3)} portions per guest`}
            />
            <Stat
              label="Recommended production"
              value={fmtNum(f.recommendedProduction)}
              unit="portions"
              badge={<Badge tone="navy">+{(f.bufferPct * 100).toFixed(0)}% buffer</Badge>}
              hint={`${fmtNum(f.forecastConsumption, 1)} × ${(1 + f.bufferPct).toFixed(2)} = ${(f.forecastConsumption * (1 + f.bufferPct)).toFixed(1)}, rounded up to 5-portion increments`}
            />
            <Stat
              label="Expected surplus"
              value={fmtNum(f.expectedSurplus, 0)}
              unit="portions"
              hint={`${f.expectedSurplusPct.toFixed(1)}% of recommended production · estimated cost ${fmtAed(f.recommendedCost, 0)}`}
            />
            <Stat
              label="Forecast confidence"
              value={`${f.confidence}%`}
              badge={<Badge tone={conf.tone}>{conf.label}</Badge>}
              hint={`${f.observations} closed ${meal.toLowerCase()} services in history · weekday ${f.weekdayMatched ? `adjustment ×${f.weekdayFactor.toFixed(2)}` : "not applied"}`}
            />
            <Stat
              label="Saved plan for this service"
              value={fmtNum(plannedPortions)}
              unit="planned portions"
              badge={
                f.insufficientData ? undefined : plannedPortions === 0 ? (
                  <Badge tone="muted">No plan yet</Badge>
                ) : gap > 10 ? (
                  <Badge tone="danger"><ArrowUpRight size={11} /> {gap} over forecast</Badge>
                ) : gap < -10 ? (
                  <Badge tone="amber"><ArrowDownRight size={11} /> {Math.abs(gap)} under forecast</Badge>
                ) : (
                  <Badge tone="ok"><Minus size={11} /> aligned</Badge>
                )
              }
              hint={`Planned food cost ${fmtAed(plannedCost, 0)} vs ${fmtAed(f.recommendedCost, 0)} at the recommended level`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.35fr_1fr]">
            <Card className="overflow-hidden">
              <div className="flex flex-col justify-between gap-3 px-5 pt-5 sm:flex-row sm:items-start">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Dish-level recommendation</p>
                  <h2 className="mt-1 font-display text-xl font-medium text-ink">
                    {meal} · {fmtDate(date)} · {fmtNum(f.expectedGuests)} guests
                  </h2>
                </div>
                <Badge tone={conf.tone}>{f.confidence}% · {conf.label}</Badge>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                    <tr>
                      <th className="px-5 py-2.5 font-semibold">Dish</th>
                      <th className="px-3 py-2.5 font-semibold">Portions / guest</th>
                      <th className="px-3 py-2.5 font-semibold">Forecast</th>
                      <th className="px-3 py-2.5 font-semibold">Recommended</th>
                      <th className="px-3 py-2.5 font-semibold">Planned</th>
                      <th className="px-3 py-2.5 font-semibold">History waste</th>
                      <th className="px-5 py-2.5 font-semibold">Cost at recommended</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {f.recipes.map((r) => {
                      const planned = planMap.get(r.recipeId) ?? 0;
                      const delta = r.recommendedProduction - planned;
                      return (
                        <tr key={r.recipeId}>
                          <td className="px-5 py-3">
                            <p className="font-semibold text-ink">{r.name}</p>
                            <p className="mt-0.5 text-[11px] text-muted">
                              {r.course} · {fmtAed(r.costPerPortion, 2)}/portion
                            </p>
                          </td>
                          {r.observations === 0 ? (
                            <td colSpan={6} className="px-3 py-3 text-[11px] italic text-muted">
                              No closed history for this dish yet — no recommendation is invented. {planned > 0 ? `Saved plan keeps ${planned} portions.` : ""}
                            </td>
                          ) : (
                            <>
                              <td className="px-3 py-3 text-ink">{r.historicalRate.toFixed(3)}</td>
                              <td className="px-3 py-3 text-ink">{fmtNum(r.forecastConsumption, 1)}</td>
                              <td className="px-3 py-3 font-semibold text-ink">{fmtNum(r.recommendedProduction)}</td>
                              <td className="px-3 py-3">
                                <span className="text-ink">{fmtNum(planned)}</span>
                                {planned > 0 && delta !== 0 ? (
                                  <span className={`ml-1.5 text-[11px] font-medium ${delta < 0 ? "text-danger" : "text-forest-600"}`}>
                                    ({delta > 0 ? "+" : ""}{delta})
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-3 py-3">
                                <span className={r.historicalDiscardPct && r.historicalDiscardPct >= 10 ? "font-medium text-danger" : "text-ink-soft"}>
                                  {r.historicalDiscardPct ?? 0}% discarded
                                </span>
                                <span className="block text-[11px] text-muted">over {r.observations} services</span>
                              </td>
                              <td className="px-5 py-3 text-ink">{fmtAed(r.recommendedCost, 2)}</td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t border-line bg-ivory/60 text-xs font-semibold text-ink">
                    <tr>
                      <td className="px-5 py-3">Service total</td>
                      <td className="px-3 py-3" />
                      <td className="px-3 py-3">{fmtNum(f.forecastConsumption, 1)}</td>
                      <td className="px-3 py-3">{fmtNum(f.recommendedProduction)}</td>
                      <td className="px-3 py-3">{fmtNum(plannedPortions)}</td>
                      <td className="px-3 py-3 text-muted">avg waste {f.historical.wastePct}%</td>
                      <td className="px-5 py-3">{fmtAed(f.recommendedCost, 2)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div className="border-t border-line px-5 py-4">
                <CreateAdjustmentButton date={date} mealType={meal} guests={f.expectedGuests} />
                <p className="mt-2 text-[11px] leading-relaxed text-muted">
                  Creates a pending production-adjustment proposal. The saved meal plan stays exactly as it is until a
                  manager approves it in Meal Planning.
                </p>
              </div>
            </Card>

            <div className="space-y-4">
              <Card className="p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">How this number was built</p>
                <h2 className="mt-1 font-display text-xl font-medium text-ink">Full transparency</h2>
                <ol className="mt-4 space-y-3">
                  {f.reasons.map((reason, index) => (
                    <li key={index} className="flex gap-3 text-xs leading-relaxed text-ink-soft">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-navy-50 text-[10px] font-semibold text-navy-800">
                        {index + 1}
                      </span>
                      <span>{reason}</span>
                    </li>
                  ))}
                </ol>
                {f.warnings.length > 0 ? (
                  <div className="mt-4 space-y-2">
                    {f.warnings.map((warning, index) => (
                      <p key={index} className="flex items-start gap-2 rounded-xl border border-amber-warn/20 bg-amber-soft px-3 py-2 text-[11px] leading-relaxed text-ink-soft">
                        <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-warn" />
                        {warning}
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 flex items-center gap-2 rounded-xl bg-sage-50 px-3 py-2 text-[11px] text-ink-soft">
                    <CheckCircle2 size={13} className="text-forest-600" /> Data quality checks passed — no warnings for this service.
                  </p>
                )}
              </Card>

              <Card className="p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Historical comparison</p>
                <h2 className="mt-1 font-display text-xl font-medium text-ink">Last {f.historical.windowSize} closed {meal.toLowerCase()} services</h2>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                  <div>
                    <dt className="text-muted">Avg guests</dt>
                    <dd className="mt-0.5 font-semibold text-ink">{fmtNum(f.historical.avgGuests)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Avg produced</dt>
                    <dd className="mt-0.5 font-semibold text-ink">{fmtNum(f.historical.avgProduced, 1)} portions</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Avg consumed</dt>
                    <dd className="mt-0.5 font-semibold text-ink">{fmtNum(f.historical.avgConsumed, 1)} portions</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Avg surplus</dt>
                    <dd className="mt-0.5 font-semibold text-ink">{fmtNum(f.historical.avgSurplus, 1)} portions ({f.historical.avgSurplusPct}%)</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Historical waste</dt>
                    <dd className="mt-0.5 font-semibold text-ink">{f.historical.wastePct}% discarded</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Historical efficiency</dt>
                    <dd className="mt-0.5 font-semibold text-ink">{f.historical.efficiencyPct}% consumed</dd>
                  </div>
                </dl>
                {f.historical.sameWeekday ? (
                  <div className="mt-4 rounded-xl border border-line bg-ivory px-3.5 py-3 text-[11px] leading-relaxed text-ink-soft">
                    <p className="flex items-center gap-1.5 font-semibold text-ink">
                      <Info size={12} className="text-navy-700" /> Most recent {weekdayName(date)} service — {fmtDate(f.historical.sameWeekday.date)}
                    </p>
                    <p className="mt-1">
                      {f.historical.sameWeekday.guests} guests · produced {f.historical.sameWeekday.produced} · consumed{" "}
                      {f.historical.sameWeekday.consumed} · discarded {f.historical.sameWeekday.discarded} ·{" "}
                      {f.historical.sameWeekday.surplusPct}% surplus
                    </p>
                  </div>
                ) : (
                  <p className="mt-4 rounded-xl border border-line bg-ivory px-3.5 py-3 text-[11px] text-muted">
                    No closed {weekdayName(date)} service in history yet.
                  </p>
                )}
                <p className="mt-3 text-[11px] leading-relaxed text-muted">
                  Base rate {f.baseRatePerGuest.toFixed(3)} vs applied rate {f.ratePerGuest.toFixed(3)} portions per guest.
                  {f.weekdayMatched ? ` ${weekdayName(date)} demand runs ${f.weekdayFactor >= 1 ? "above" : "below"} average (×${f.weekdayFactor.toFixed(2)}).` : ""}
                </p>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
