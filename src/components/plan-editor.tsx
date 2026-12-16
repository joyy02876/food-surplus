"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw, Save, TrendingDown, TrendingUp } from "lucide-react";
import { sendJson } from "@/lib/client";
import { fmtAed, fmtNum, fmtQty } from "@/lib/format";
import { Badge, buttonClass, cx, inputClass } from "@/components/ui";

export interface PlanRecipe {
  id: string;
  name: string;
  course: string;
  portions: number;
  costPerPortion: number;
  recommended: number | null;
  items: Array<{ ingredientId: string; name: string; unit: string; qty: number; unitPrice: number }>;
}

function toPortion(value: string): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function PlanEditor({
  date,
  mealType,
  guests,
  dailyBudget,
  recipes,
}: {
  date: string;
  mealType: string;
  guests: number;
  dailyBudget: number;
  recipes: PlanRecipe[];
}) {
  const router = useRouter();
  const [guestInput, setGuestInput] = useState(String(guests));
  const [portions, setPortions] = useState<Record<string, string>>(
    Object.fromEntries(recipes.map((recipe) => [recipe.id, String(recipe.portions)])),
  );
  const [saved, setSaved] = useState<{ guests: number; portions: Record<string, number> }>({
    guests,
    portions: Object.fromEntries(recipes.map((recipe) => [recipe.id, recipe.portions])),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const guestCount = Math.round(Number(guestInput));
  const guestValid = Number.isFinite(guestCount) && guestCount >= 1 && guestCount <= 20000;

  const totals = useMemo(() => {
    let totalPortions = 0;
    let totalCost = 0;
    const ingredients = new Map<string, { name: string; unit: string; qty: number; unitPrice: number; cost: number }>();
    for (const recipe of recipes) {
      const n = toPortion(portions[recipe.id] ?? "0");
      totalPortions += n;
      totalCost += n * recipe.costPerPortion;
      for (const item of recipe.items) {
        const qty = item.qty * n;
        const existing = ingredients.get(item.ingredientId);
        if (existing) {
          existing.qty += qty;
          existing.cost = existing.qty * existing.unitPrice;
        } else {
          ingredients.set(item.ingredientId, {
            name: item.name,
            unit: item.unit,
            qty,
            unitPrice: item.unitPrice,
            cost: qty * item.unitPrice,
          });
        }
      }
    }
    const ingredientList = [...ingredients.values()].sort((a, b) => b.cost - a.cost);
    const costCheck = ingredientList.reduce((sum, item) => sum + item.cost, 0);
    return { totalPortions, totalCost, ingredientList, costCheck };
  }, [portions, recipes]);

  const dirty =
    guestInput !== String(saved.guests) ||
    recipes.some((recipe) => toPortion(portions[recipe.id] ?? "0") !== (saved.portions[recipe.id] ?? 0));

  const setPortion = (recipeId: string, value: string) => {
    setPortions((prev) => ({ ...prev, [recipeId]: value }));
    setMessage(null);
  };

  const bump = (recipeId: string, delta: number) => {
    const current = toPortion(portions[recipeId] ?? "0");
    setPortion(recipeId, String(Math.max(0, current + delta)));
  };

  const reset = () => {
    setGuestInput(String(saved.guests));
    setPortions(Object.fromEntries(recipes.map((recipe) => [recipe.id, String(saved.portions[recipe.id] ?? 0)])));
    setError(null);
    setMessage(null);
  };

  const save = async () => {
    setError(null);
    setMessage(null);
    if (!guestValid) {
      setError("Guests must be a whole number between 1 and 20,000.");
      return;
    }
    if (totals.totalPortions <= 0) {
      setError("Set at least one dish above 0 portions before saving.");
      return;
    }
    setBusy(true);
    const result = await sendJson("/api/plan", {
      date,
      mealType,
      guests: guestCount,
      entries: recipes.map((recipe) => ({ recipeId: recipe.id, portions: toPortion(portions[recipe.id] ?? "0") })),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "The plan could not be saved.");
      return;
    }
    const data = result.data as { message?: string };
    const next: Record<string, number> = {};
    for (const recipe of recipes) next[recipe.id] = toPortion(portions[recipe.id] ?? "0");
    setSaved({ guests: guestCount, portions: next });
    setMessage(data.message ?? "Plan saved.");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-ivory/70 px-4 py-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:max-w-[220px]">
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-muted" htmlFor="plan-guests">
            Expected guests
          </label>
          <input
            id="plan-guests"
            type="number"
            min={1}
            max={20000}
            step={1}
            className={inputClass}
            value={guestInput}
            onChange={(event) => {
              setGuestInput(event.target.value);
              setMessage(null);
            }}
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl bg-paper px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Total portions</p>
            <p className="mt-0.5 text-sm font-semibold text-ink">{fmtNum(totals.totalPortions)}</p>
          </div>
          <div className="rounded-xl bg-paper px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Service cost</p>
            <p className="mt-0.5 text-sm font-semibold text-ink">{fmtAed(totals.totalCost, 2)}</p>
          </div>
          <div className="rounded-xl bg-paper px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Cost per guest</p>
            <p className="mt-0.5 text-sm font-semibold text-ink">
              {guestValid && guestCount > 0 ? fmtAed(totals.totalCost / guestCount, 2) : "—"}
            </p>
          </div>
          <div className="rounded-xl bg-paper px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Share of daily budget</p>
            <p className="mt-0.5 text-sm font-semibold text-ink">
              {dailyBudget > 0 ? `${((totals.totalCost / dailyBudget) * 100).toFixed(1)}%` : "—"}
            </p>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Dish</th>
              <th className="px-3 py-2.5 font-semibold">Course</th>
              <th className="px-3 py-2.5 font-semibold">Cost / portion</th>
              <th className="px-3 py-2.5 font-semibold">Forecast rec.</th>
              <th className="px-3 py-2.5 font-semibold">Planned portions</th>
              <th className="px-3 py-2.5 font-semibold">Line cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line bg-paper">
            {recipes.map((recipe) => {
              const n = toPortion(portions[recipe.id] ?? "0");
              const savedN = saved.portions[recipe.id] ?? 0;
              return (
                <tr key={recipe.id} className="align-middle">
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-ink">{recipe.name}</p>
                    {n !== savedN ? (
                      <p className="mt-0.5 text-[11px] text-amber-warn">
                        saved {savedN} → {n} ({n - savedN > 0 ? "+" : ""}
                        {n - savedN})
                      </p>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-ink-soft">{recipe.course}</td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtAed(recipe.costPerPortion, 2)}</td>
                  <td className="px-3 py-2.5 text-ink-soft">
                    {recipe.recommended === null ? (
                      <span className="text-muted">No history</span>
                    ) : (
                      fmtNum(recipe.recommended)
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Reduce ${recipe.name} by 5 portions`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-line-strong bg-paper text-ink-soft hover:border-navy-600 hover:text-navy-700"
                        onClick={() => bump(recipe.id, -5)}
                      >
                        −
                      </button>
                      <input
                        aria-label={`${recipe.name} planned portions`}
                        type="number"
                        min={0}
                        max={100000}
                        step={5}
                        className={`${inputClass} w-20 px-2 py-1 text-xs`}
                        value={portions[recipe.id] ?? "0"}
                        onChange={(event) => setPortion(recipe.id, event.target.value)}
                      />
                      <button
                        type="button"
                        aria-label={`Increase ${recipe.name} by 5 portions`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-line-strong bg-paper text-ink-soft hover:border-navy-600 hover:text-navy-700"
                        onClick={() => bump(recipe.id, 5)}
                      >
                        +
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-medium text-ink">{fmtAed(n * recipe.costPerPortion, 2)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t border-line bg-ivory text-xs">
            <tr>
              <td className="px-4 py-2.5 font-semibold text-ink" colSpan={4}>
                Service total
              </td>
              <td className="px-3 py-2.5 font-semibold text-ink">{fmtNum(totals.totalPortions)} portions</td>
              <td className="px-3 py-2.5 font-semibold text-ink">{fmtAed(totals.totalCost, 2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {error ? (
        <p className="rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-xl border border-ok/20 bg-[#e7efe6] px-3 py-2 text-xs leading-relaxed text-[#2e6a4e]">{message}</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass("primary", "md")} disabled={busy || !dirty} onClick={() => void save()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          {busy ? "Saving…" : "Save plan"}
        </button>
        <button type="button" className={buttonClass("secondary", "md")} disabled={busy || !dirty} onClick={reset}>
          <RotateCcw size={14} /> Discard changes
        </button>
        <span className="text-[11px] text-muted">
          {dirty ? (
            <span className="inline-flex items-center gap-1 font-medium text-amber-warn">
              <TrendingUp size={12} /> Unsaved changes
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <TrendingDown size={12} /> Matches the saved plan
            </span>
          )}
        </span>
      </div>

      <div className="rounded-2xl border border-line bg-paper p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Ingredient requirements</p>
            <h3 className="mt-0.5 font-display text-lg font-medium text-ink">
              What these portions draw from stock
            </h3>
          </div>
          <Badge tone="sage">
            {totals.ingredientList.length} ingredient{totals.ingredientList.length === 1 ? "" : "s"}
          </Badge>
        </div>
        {totals.ingredientList.length === 0 ? (
          <p className="mt-3 text-xs text-muted">No portions planned yet — set dish quantities above to see ingredient needs.</p>
        ) : (
          <div className="mt-3 max-h-[320px] overflow-auto rounded-xl border border-line">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead className="sticky top-0 border-b border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-3 py-2 font-semibold">Ingredient</th>
                  <th className="px-3 py-2 font-semibold">Required</th>
                  <th className="px-3 py-2 font-semibold">Estimated cost</th>
                  <th className="px-3 py-2 font-semibold">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {totals.ingredientList.map((item) => (
                  <tr key={`${item.name}-${item.unit}`}>
                    <td className="px-3 py-2 font-medium text-ink">{item.name}</td>
                    <td className="px-3 py-2 text-ink-soft">{fmtQty(item.qty, item.unit)}</td>
                    <td className="px-3 py-2 text-ink-soft">{fmtAed(item.cost, 2)}</td>
                    <td className={cx("px-3 py-2 text-ink-soft", item.cost / Math.max(1, totals.costCheck) > 0.2 && "font-semibold text-ink")}>
                      {totals.costCheck > 0 ? `${((item.cost / totals.costCheck) * 100).toFixed(1)}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2.5 text-[11px] leading-relaxed text-muted">
          Requirements are portions × recipe quantities from this property&apos;s own recipes. Saving the plan updates
          the meal plan only — stock levels are not changed here, and the Inventory page nets these needs against
          usable, unexpired stock.
        </p>
      </div>
    </div>
  );
}
