"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Calculator, CheckCircle2, Loader2, Send, ShieldCheck, AlertTriangle } from "lucide-react";
import { sendJson } from "@/lib/client";
import type { OptimizerResult } from "@/lib/optimizer";
import { MEALS } from "@/lib/dates";
import { fmtAed, fmtNum } from "@/lib/format";
import { Badge, buttonClass, inputClass, labelClass } from "@/components/ui";

export function OptimizerPanel({
  date,
  mealType,
  guests,
  budget,
  bufferPct,
}: {
  date: string;
  mealType: string;
  guests: number;
  budget: number;
  bufferPct: number;
}) {
  const router = useRouter();
  const [formDate, setFormDate] = useState(date);
  const [formMeal, setFormMeal] = useState(mealType);
  const [formGuests, setFormGuests] = useState(String(guests));
  const [formBudget, setFormBudget] = useState(String(budget));
  const [result, setResult] = useState<OptimizerResult | null>(null);
  const [busy, setBusy] = useState<"run" | "propose" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<string | null>(null);

  const run = async () => {
    setError(null);
    setProposal(null);
    const guestsNum = Math.round(Number(formGuests));
    const budgetNum = Number(formBudget);
    if (!Number.isFinite(guestsNum) || guestsNum < 1 || guestsNum > 20000) {
      setError("Guests must be a whole number between 1 and 20,000.");
      return;
    }
    if (!Number.isFinite(budgetNum) || budgetNum <= 0) {
      setError("Enter a budget above 0 AED.");
      return;
    }
    setBusy("run");
    const response = await sendJson("/api/optimize", {
      date: formDate,
      mealType: formMeal,
      guests: guestsNum,
      budget: budgetNum,
    });
    setBusy(null);
    if (!response.ok) {
      setError(response.error ?? "The optimizer could not run.");
      return;
    }
    setResult(response.data as OptimizerResult);
  };

  const sendForApproval = async () => {
    if (!result) return;
    setError(null);
    setProposal(null);
    setBusy("propose");
    const response = await sendJson("/api/proposals", {
      action: "create_optimizer",
      date: result.date,
      mealType: result.mealType,
      guests: result.guests,
      budget: result.budget,
      bufferPct: result.bufferPct,
    });
    setBusy(null);
    if (!response.ok) {
      setError(response.error ?? "The proposal could not be drafted.");
      return;
    }
    const data = response.data as { title?: string; message?: string };
    setProposal(data.message ?? `Pending proposal drafted: ${data.title ?? "Budget optimization"}. Review it below and approve to apply.`);
    router.refresh();
  };

  const savingsPct = result && result.originalCost > 0 ? (result.savings / result.originalCost) * 100 : 0;

  return (
    <div className="space-y-4">
      <p className="text-xs leading-relaxed text-ink-soft">
        Test a budget for one service without touching the saved plan. The optimizer forecasts demand at your guest
        count, checks the real recipe cost, then proposes changes within hard limits: every dish keeps a minimum
        service floor, and substitutions only move portions to an existing cheaper recipe on this menu. Your safety
        buffer of {(bufferPct * 100).toFixed(0)}% is applied to forecast consumption.
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <label className={labelClass} htmlFor="opt-date">
            Service date
          </label>
          <input id="opt-date" type="date" className={inputClass} value={formDate} onChange={(event) => setFormDate(event.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="opt-meal">
            Meal
          </label>
          <select id="opt-meal" className={inputClass} value={formMeal} onChange={(event) => setFormMeal(event.target.value)}>
            {MEALS.map((meal) => (
              <option key={meal} value={meal}>
                {meal}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="opt-guests">
            Guests
          </label>
          <input
            id="opt-guests"
            type="number"
            min={1}
            max={20000}
            step={1}
            className={inputClass}
            value={formGuests}
            onChange={(event) => setFormGuests(event.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="opt-budget">
            Budget for this service (AED)
          </label>
          <input
            id="opt-budget"
            type="number"
            min={1}
            step={10}
            className={inputClass}
            value={formBudget}
            onChange={(event) => setFormBudget(event.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass("primary", "md")} disabled={busy !== null} onClick={() => void run()}>
          {busy === "run" ? <Loader2 size={14} className="animate-spin" /> : <Calculator size={14} />}
          {busy === "run" ? "Optimizing…" : "Run optimizer"}
        </button>
        <span className="text-[11px] text-muted">Simulation only — nothing is saved or applied.</span>
      </div>

      {error ? (
        <p className="rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="space-y-4 rounded-2xl border border-line bg-ivory/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-medium text-ink">
              Result for {result.mealType} on {result.date} · {fmtNum(result.guests)} guests
            </h3>
            <Badge tone={result.alreadyWithinBudget ? "ok" : result.meetsBudget ? "ok" : "amber"}>
              {result.alreadyWithinBudget
                ? "Already within budget"
                : result.meetsBudget
                  ? "Meets the budget"
                  : "Still above budget"}
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div className="rounded-xl bg-paper px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Original cost</p>
              <p className="mt-1 text-sm font-semibold text-ink">{fmtAed(result.originalCost, 2)}</p>
            </div>
            <div className="rounded-xl bg-paper px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Budget</p>
              <p className="mt-1 text-sm font-semibold text-ink">{fmtAed(result.budget, 2)}</p>
            </div>
            <div className="rounded-xl bg-paper px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                {result.overBy > 0 ? "Over budget by" : "Headroom"}
              </p>
              <p className={`mt-1 text-sm font-semibold ${result.overBy > 0 ? "text-danger" : "text-forest-600"}`}>
                {fmtAed(Math.abs(result.overBy), 2)}
              </p>
            </div>
            <div className="rounded-xl bg-paper px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Optimized cost</p>
              <p className="mt-1 text-sm font-semibold text-ink">{fmtAed(result.optimizedCost, 2)}</p>
            </div>
            <div className="rounded-xl bg-paper px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Savings</p>
              <p className={`mt-1 text-sm font-semibold ${result.savings > 0 ? "text-forest-600" : "text-muted"}`}>
                {result.savings > 0 ? `${fmtAed(result.savings, 2)} (${savingsPct.toFixed(1)}%)` : "—"}
              </p>
            </div>
          </div>

          <div
            className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-xs leading-relaxed ${
              result.meetsBudget || result.alreadyWithinBudget ? "bg-[#e7efe6] text-[#2e6a4e]" : "bg-amber-soft text-ink-soft"
            }`}
          >
            {result.meetsBudget || result.alreadyWithinBudget ? (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
            ) : (
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-warn" />
            )}
            <span>
              {result.alreadyWithinBudget
                ? "The baseline plan already fits this budget — no changes are proposed."
                : result.meetsBudget
                  ? `The optimized menu fits the budget with ${fmtAed(Math.abs(result.budgetDifference), 2)} to spare.`
                  : `Even after all allowed changes the menu is ${fmtAed(result.remainingOver, 2)} above budget. Minimum service portions were not cut to force the target — raise the budget or change the menu itself.`}
            </span>
          </div>

          {result.changes.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-line bg-paper">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="border-b border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Dish</th>
                    <th className="px-3 py-2 font-semibold">Current</th>
                    <th className="px-3 py-2 font-semibold">Proposed</th>
                    <th className="px-3 py-2 font-semibold">Change</th>
                    <th className="px-3 py-2 font-semibold">Why</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {result.changes.map((change) => (
                    <tr key={change.recipeId} className="align-top">
                      <td className="px-3 py-2.5 font-medium text-ink">{change.recipeName}</td>
                      <td className="px-3 py-2.5 text-ink-soft">{change.fromPortions}</td>
                      <td className="px-3 py-2.5 font-semibold text-ink">{change.toPortions}</td>
                      <td className={`px-3 py-2.5 font-medium ${change.toPortions < change.fromPortions ? "text-forest-600" : "text-navy-700"}`}>
                        {change.toPortions - change.fromPortions > 0 ? "+" : ""}
                        {change.toPortions - change.fromPortions}
                      </td>
                      <td className="max-w-[360px] px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">{change.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <details className="rounded-xl border border-line bg-paper px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-soft">
            <summary className="cursor-pointer font-semibold text-ink">
              All dishes, floors and forecast ({result.rows.length} dishes)
            </summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[11px]">
                <thead className="text-[10px] uppercase tracking-[0.1em] text-muted">
                  <tr>
                    <th className="py-1.5 pr-3 font-semibold">Dish</th>
                    <th className="py-1.5 pr-3 font-semibold">Cost / portion</th>
                    <th className="py-1.5 pr-3 font-semibold">Forecast demand</th>
                    <th className="py-1.5 pr-3 font-semibold">Service floor</th>
                    <th className="py-1.5 pr-3 font-semibold">Baseline</th>
                    <th className="py-1.5 font-semibold">Optimized</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {result.rows.map((row) => (
                    <tr key={row.recipeId}>
                      <td className="py-1.5 pr-3 font-medium text-ink">
                        {row.recipeName} <span className="font-normal text-muted">· {row.course}</span>
                      </td>
                      <td className="py-1.5 pr-3">{fmtAed(row.costPerPortion, 2)}</td>
                      <td className="py-1.5 pr-3">{row.forecastPortions}</td>
                      <td className="py-1.5 pr-3">{row.floorPortions}</td>
                      <td className="py-1.5 pr-3">{row.baselinePortions}</td>
                      <td className="py-1.5 font-semibold text-ink">{row.optimizedPortions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          {result.notes.length > 0 ? (
            <details className="rounded-xl border border-line bg-paper px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-soft">
              <summary className="cursor-pointer font-semibold text-ink">
                Calculation detail ({result.notes.length} {result.notes.length === 1 ? "step" : "steps"})
              </summary>
              <ul className="mt-2 space-y-1.5">
                {result.notes.map((line, index) => (
                  <li key={index} className="flex gap-2">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-navy-600" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {result.changes.length > 0 ? (
            <div className="space-y-2 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={buttonClass("primary", "md")} disabled={busy !== null || proposal !== null} onClick={() => void sendForApproval()}>
                  {busy === "propose" ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  {busy === "propose" ? "Drafting proposal…" : proposal ? "Proposal drafted" : "Send to approval"}
                </button>
                <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                  <ShieldCheck size={12} /> Applying requires a manager to approve the proposal below.
                </span>
              </div>
              {proposal ? (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-ok/20 bg-[#e7efe6] px-3 py-2 text-xs leading-relaxed text-[#2e6a4e]">
                  <CheckCircle2 size={13} className="shrink-0" />
                  <span>{proposal}</span>
                  <Link href="#proposals" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
                    Go to proposals <ArrowRight size={12} />
                  </Link>
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
