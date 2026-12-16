"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Save } from "lucide-react";
import { sendJson } from "@/lib/client";
import { MEALS, fmtDate } from "@/lib/dates";
import { fmtAed, fmtNum } from "@/lib/format";
import { buttonClass, inputClass, labelClass } from "@/components/ui";

export interface WasteFormRecipe {
  id: string;
  name: string;
  mealType: string;
  costPerPortion: number;
}

export function WasteForm({
  dates,
  recipes,
  defaultDate,
}: {
  dates: string[];
  recipes: WasteFormRecipe[];
  defaultDate: string;
}) {
  const router = useRouter();
  const [date, setDate] = useState(defaultDate);
  const [mealType, setMealType] = useState<string>("Breakfast");
  const [recipeId, setRecipeId] = useState("");
  const [produced, setProduced] = useState("");
  const [consumed, setConsumed] = useState("");
  const [discarded, setDiscarded] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const options = useMemo(() => recipes.filter((recipe) => recipe.mealType === mealType), [recipes, mealType]);
  const selectedId = options.some((recipe) => recipe.id === recipeId) ? recipeId : (options[0]?.id ?? "");
  const selected = options.find((recipe) => recipe.id === selectedId);

  const preview = useMemo(() => {
    const p = Number(produced);
    const c = Number(consumed);
    const d = Number(discarded);
    const valid = [p, c, d].every((n) => Number.isFinite(n) && n >= 0) && produced !== "" && consumed !== "" && discarded !== "";
    if (!valid || p <= 0) return null;
    const surplus = p - c;
    const cost = selected?.costPerPortion ?? 0;
    return {
      surplus,
      surplusPct: (surplus / p) * 100,
      wastePct: c > p ? null : (d / p) * 100,
      surplusCost: Math.max(0, surplus) * cost,
      discardCost: c > p ? null : d * cost,
      consumedOver: c > p,
      discardedOver: c <= p && d > p - c,
    };
  }, [produced, consumed, discarded, selected]);

  const submit = async () => {
    setError(null);
    setMessage(null);
    if (!selectedId) {
      setError("Choose a dish on this meal's menu.");
      return;
    }
    if (produced === "" || consumed === "" || discarded === "") {
      setError("Enter produced, consumed and discarded portions.");
      return;
    }
    setBusy(true);
    const result = await sendJson("/api/waste", {
      date,
      mealType,
      recipeId: selectedId,
      produced: Number(produced),
      consumed: Number(consumed),
      discarded: Number(discarded),
      note,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "The service record could not be saved.");
      return;
    }
    const data = result.data as { message?: string };
    setMessage(data.message ?? "Service record saved.");
    setProduced("");
    setConsumed("");
    setDiscarded("");
    setNote("");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={labelClass} htmlFor="waste-date">
            Service date
          </label>
          <select id="waste-date" className={inputClass} value={date} onChange={(event) => setDate(event.target.value)}>
            {dates.map((option) => (
              <option key={option} value={option}>
                {fmtDate(option)}
                {option === defaultDate ? " (today)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="waste-meal">
            Meal
          </label>
          <select
            id="waste-meal"
            className={inputClass}
            value={mealType}
            onChange={(event) => {
              setMealType(event.target.value);
              setRecipeId("");
            }}
          >
            {MEALS.map((meal) => (
              <option key={meal} value={meal}>
                {meal}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="waste-recipe">
            Dish
          </label>
          <select id="waste-recipe" className={inputClass} value={selectedId} onChange={(event) => setRecipeId(event.target.value)}>
            {options.map((recipe) => (
              <option key={recipe.id} value={recipe.id}>
                {recipe.name} — {fmtAed(recipe.costPerPortion, 2)}/portion
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="waste-produced">
            Produced (portions)
          </label>
          <input
            id="waste-produced"
            type="number"
            min={1}
            step={1}
            className={inputClass}
            value={produced}
            onChange={(event) => setProduced(event.target.value)}
            placeholder="e.g. 120"
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="waste-consumed">
            Consumed (portions)
          </label>
          <input
            id="waste-consumed"
            type="number"
            min={0}
            step={1}
            className={inputClass}
            value={consumed}
            onChange={(event) => setConsumed(event.target.value)}
            placeholder="e.g. 96"
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="waste-discarded">
            Discarded (portions)
          </label>
          <input
            id="waste-discarded"
            type="number"
            min={0}
            step={1}
            className={inputClass}
            value={discarded}
            onChange={(event) => setDiscarded(event.target.value)}
            placeholder="e.g. 12"
          />
        </div>
      </div>
      <div>
        <label className={labelClass} htmlFor="waste-note">
          Note (optional)
        </label>
        <input
          id="waste-note"
          className={inputClass}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="e.g. Buffet line closed early — pancakes left over"
          maxLength={240}
        />
      </div>

      {preview ? (
        <p className="rounded-xl bg-ivory px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-soft">
          <span className="font-semibold text-ink">Live calculation:</span> surplus{" "}
          {preview.consumedOver ? "—" : `${fmtNum(preview.surplus)} portions (${preview.surplusPct.toFixed(1)}% of production)`} · usable
          surplus is kept, not wasted · waste{" "}
          {preview.wastePct === null ? "—" : `${preview.wastePct.toFixed(1)}% (${fmtNum(Number(discarded))} discarded × ${fmtAed(selected?.costPerPortion ?? 0, 2)} = ${fmtAed(preview.discardCost ?? 0, 2)})`}
          {preview.consumedOver ? " — consumed cannot exceed produced." : preview.discardedOver ? " — discarded exceeds surplus: leftovers that were not discarded count as usable surplus." : ""}
        </p>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="flex items-start gap-2 rounded-xl border border-ok/20 bg-[#e7efe6] px-3 py-2 text-xs leading-relaxed text-[#2e6a4e]">
          <CheckCircle2 size={13} className="mt-0.5 shrink-0" />
          <span>{message}</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass("primary", "md")} disabled={busy} onClick={() => void submit()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          {busy ? "Recording…" : "Record service data"}
        </button>
        <span className="text-[11px] text-muted">
          Recording the same dish, date and meal again updates that entry instead of duplicating it.
        </span>
      </div>
    </div>
  );
}
