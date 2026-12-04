"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Check, ChevronDown, TriangleAlert } from "lucide-react";
import { Badge, Meter, cx } from "@/components/ui";
import { sendJson } from "@/lib/client";
import { fmtAed, fmtKg } from "@/lib/format";
import {
  confidenceLabel,
  forecastDish,
  ingredientNeeds,
  summarizeForecasts,
  type DishForecast,
} from "@/lib/forecast";
import { SimulatorBars } from "@/components/charts";
import type { Dish, Ingredient, Service, Weekday } from "@/lib/types";

interface SimulatorProps {
  dishes: Dish[];
  ingredients: Ingredient[];
  services: Service[];
  date: string;
  weekday: Weekday;
  serviceType: string;
  expectedGuests: number;
  focusDish?: string;
}

export function Simulator({
  dishes,
  ingredients,
  services,
  date,
  weekday,
  serviceType,
  expectedGuests,
  focusDish,
}: SimulatorProps) {
  const [guests, setGuests] = useState(expectedGuests);
  const ctx = { date, weekday, serviceType };

  const forecasts = dishes.map((dish) => forecastDish(dish, guests, ctx, services));
  const baseline = dishes.map((dish) => forecastDish(dish, expectedGuests, ctx, services));
  const totals = summarizeForecasts(forecasts);
  const baselineTotals = summarizeForecasts(baseline);
  const needs = ingredientNeeds(
    dishes,
    Object.fromEntries(forecasts.map((forecast) => [forecast.dishId, forecast.recommended])),
    ingredients,
  );
  const ingredientCost = needs.reduce((sum, need) => sum + need.cost, 0);
  const hypothetical = guests !== expectedGuests;
  const [openReason, setOpenReason] = useState<string | null>(focusDish ?? null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
            What-if kitchen simulator
          </p>
          <h2 className="mt-1 font-display text-2xl font-medium tracking-[-0.01em] text-ink">
            Move attendance. Watch the kitchen change.
          </h2>
          <p className="mt-1 max-w-xl text-sm text-ink-soft">
            Drag the guest count and the agent recomputes preparation quantities, ingredient
            requirements and estimated cost against your current kitchen habits.
          </p>
        </div>
        <Badge tone="sage">Simulation — never saved to operations</Badge>
      </div>

      <div className="rounded-2xl border border-line bg-ivory/60 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              Expected dinner attendance
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-display text-5xl font-medium leading-none text-ink">
                {guests}
              </span>
              <span className="text-sm text-muted">guests</span>
              <span className="ml-2 rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-muted">
                {weekday} service
              </span>
            </div>
          </div>
          <p className="text-right text-xs text-muted">
            Tonight&apos;s saved plan assumes <span className="font-semibold text-ink">{expectedGuests}</span>
            <br />
            {hypothetical
              ? `${guests > expectedGuests ? "+" : ""}${guests - expectedGuests} guests vs the booking`
              : "matching the current reservation"}
          </p>
        </div>

        <input
          type="range"
          min={180}
          max={320}
          step={5}
          value={guests}
          onChange={(event) => setGuests(Number(event.target.value))}
          className="mt-6 w-full accent-[#1e5140]"
          aria-label="Expected dinner attendance"
        />
        <div className="mt-1 flex justify-between text-[10px] uppercase tracking-[0.12em] text-muted">
          <span>180</span>
          <span>220</span>
          <span>260</span>
          <span>280</span>
          <span>320</span>
        </div>
      </div>

      {hypothetical ? (
        <p className="flex items-start gap-2 rounded-xl border border-amber-warn/20 bg-amber-soft px-3.5 py-2.5 text-xs leading-relaxed text-amber-warn">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          Hypothetical scenario. Approving tonight&apos;s plan uses the {expectedGuests}-guest booking; use
          this view to pressure-test the numbers with judges or your team.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SimTile label="FoodWise plan" value={totals.portions.toLocaleString("en-US")} unit="portions" tone="forest" />
        <SimTile label="Current habit" value={totals.habitPortions.toLocaleString("en-US")} unit="portions" />
        <SimTile label="Surplus avoided" value={totals.avoidedKg.toFixed(1)} unit="kg est." tone="forest" />
        <SimTile label="Cost avoided" value={fmtAed(totals.avoidedCost)} unit="est." tone="forest" />
      </div>

      {hypothetical ? (
        <p className="flex items-center gap-2 text-xs text-muted">
          <ArrowLeftRight size={13} />
          vs {expectedGuests} guests: {baselineTotals.portions} → {totals.portions} portions
          ({guests > expectedGuests ? "+" : ""}
          {totals.portions - baselineTotals.portions}), cost avoided{" "}
          {fmtAed(baselineTotals.avoidedCost)} → {fmtAed(totals.avoidedCost)}.
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="rounded-2xl border border-line bg-paper p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium text-ink">Current habit vs FoodWise plan</p>
            <span className="text-[11px] text-muted">portions</span>
          </div>
          <SimulatorChartMount
            data={forecasts.map((forecast) => ({
              name: forecast.dishName.split(" ")[0],
              habit: forecast.habit,
              plan: forecast.recommended,
            }))}
          />
        </div>

        <div className="rounded-2xl border border-line bg-paper p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-medium text-ink">Ingredient requirements</p>
            <span className="text-[11px] text-muted">{fmtAed(ingredientCost)} est. food cost</span>
          </div>
          <ul className="space-y-2">
            {needs.map((need) => (
              <li key={need.id} className="flex items-center justify-between gap-3 text-xs">
                <span className="text-ink-soft">{need.name}</span>
                <span className="flex items-center gap-2 tabular-nums">
                  <span className="text-ink">
                    {need.qty} {need.unit}
                  </span>
                  <span className="text-muted">/ {need.stock} {need.unit}</span>
                  {need.shortfall > 0 ? (
                    <Badge tone="amber">buy {need.shortfall} {need.unit}</Badge>
                  ) : (
                    <Badge tone="sage">covered</Badge>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">
            Quantities come from the recipe per portion. Inventory is the demo&apos;s current stock.
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-paper">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-sm font-medium text-ink">Dish-by-dish recommendation</p>
          <span className="text-[11px] text-muted">Tap a row for the reasoning</span>
        </div>
        <div className="divide-y divide-line">
          {forecasts.map((forecast) => {
            const open = openReason === forecast.dishId;
            return (
              <div key={forecast.dishId} className={cx(focusDish === forecast.dishId && "bg-sage-50/60")}>
                <button
                  onClick={() => setOpenReason(open ? null : forecast.dishId)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-sage-50/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{forecast.dishName}</p>
                    <p className="text-[11px] text-muted">
                      {forecast.habit} current habit · {forecast.predicted} predicted consumption
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums text-forest-800">
                        {forecast.recommended}
                      </p>
                      <p className="text-[10px] uppercase tracking-[0.1em] text-muted">
                        {forecast.gapPortions > 0 ? `−${forecast.gapPortions}` : "no change"}
                      </p>
                    </div>
                    <div className="hidden w-24 sm:block">
                      <Meter value={forecast.confidence} />
                      <p className="mt-1 text-[10px] text-muted">
                        {forecast.confidence}% {confidenceLabel(forecast.confidence)}
                      </p>
                    </div>
                    <ChevronDown
                      size={14}
                      className={cx("text-muted transition-transform", open && "rotate-180")}
                    />
                  </div>
                </button>
                {open ? <ReasonPanel forecast={forecast} open={open} /> : null}
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-muted">
        Forecast method: weighted average consumption per guest across the last 10 comparable dinner
        services ({weekday} services weighted double), plus a 6% replenishment buffer, rounded up to 5
        portions. Deterministic math — the language model never invents quantities.
      </p>
    </div>
  );
}

function ReasonPanel({ forecast, open }: { forecast: DishForecast; open: boolean }) {
  if (!open) return null;
  return (
    <div className="border-t border-line bg-ivory/50 px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
        Why {forecast.recommended} portions?
      </p>
      <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-ink-soft">
        {forecast.reasons.map((reason) => (
          <li key={reason} className="flex gap-2">
            <Check size={12} className="mt-0.5 shrink-0 text-forest-600" />
            {reason}
          </li>
        ))}
      </ul>
      {forecast.avoidedKg > 0 ? (
        <p className="mt-1.5 text-[11px] text-muted">
          If the plan holds, about {fmtKg(forecast.avoidedKg)} avoids the bin — {fmtAed(forecast.avoidedCost)}{" "}
          at the demo portion cost. Estimated.
        </p>
      ) : null}
    </div>
  );
}

function SimTile({
  label,
  value,
  unit,
  tone,
}: {
  label: string;
  value: string;
  unit: string;
  tone?: "forest";
}) {
  return (
    <div className="rounded-xl border border-line bg-paper p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">{label}</p>
      <p
        className={cx(
          "mt-1.5 font-display text-2xl font-medium leading-none",
          tone === "forest" ? "text-forest-800" : "text-ink",
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-[10px] uppercase tracking-[0.1em] text-muted">{unit}</p>
    </div>
  );
}

function SimulatorChartMount({ data }: { data: Array<{ name: string; habit: number; plan: number }> }) {
  return <SimulatorBars data={data} />;
}
