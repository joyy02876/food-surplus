"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Loader2, Pencil, ShieldCheck, X } from "lucide-react";
import { sendJson } from "@/lib/client";
import { fmtDate, fmtTime } from "@/lib/format";
import type { ProposalView } from "@/lib/proposal-view";
import { proposalStatusTone } from "@/lib/status";
import { Badge, buttonClass, cx, inputClass } from "@/components/ui";

function fmtMoney(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `AED ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const KIND_TONE = {
  budget_optimization: "navy",
  production_adjustment: "sage",
  procurement: "forest",
  menu_change: "sage",
} as const;

export function ProposalCard({ proposal, compact = false }: { proposal: ProposalView; compact?: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "edit" | "reject">("view");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [portionEdits, setPortionEdits] = useState<Record<string, string>>(
    Object.fromEntries(proposal.changes.map((change) => [change.recipeId, String(change.toPortions)])),
  );
  const [itemEdits, setItemEdits] = useState<Record<string, string>>(
    Object.fromEntries((proposal.procurement?.items ?? []).map((item) => [item.ingredientId, String(item.qty)])),
  );

  const pending = proposal.status === "pending";

  const send = async (action: "approve" | "reject" | "edit") => {
    setBusy(action);
    setError(null);
    setMessage(null);
    const body: Record<string, unknown> = { action, id: proposal.id, note };
    if (action === "edit") {
      if (proposal.kind === "procurement") {
        body.items = (proposal.procurement?.items ?? []).map((item) => ({
          ingredientId: item.ingredientId,
          qty: Number(itemEdits[item.ingredientId]),
        }));
      } else {
        body.changes = proposal.changes.map((change) => ({
          recipeId: change.recipeId,
          toPortions: Number(portionEdits[change.recipeId]),
        }));
      }
    }
    const result = await sendJson("/api/proposals", body);
    setBusy(null);
    if (!result.ok) {
      setError(result.error ?? "The action could not be completed.");
      return;
    }
    const data = result.data as { message?: string };
    setMessage(data.message ?? "Done.");
    setMode("view");
    setNote("");
    router.refresh();
  };

  return (
    <div className={cx("rounded-2xl border bg-paper p-5 shadow-card", pending ? "border-amber-warn/30" : "border-line")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={KIND_TONE[proposal.kind] ?? "sage"}>{proposal.kindLabel}</Badge>
            <Badge tone={proposalStatusTone(proposal.status)} className="capitalize">
              {proposal.status}
            </Badge>
            <span className="text-[11px] text-muted">
              Drafted {fmtDate(proposal.createdAt.slice(0, 10))} {fmtTime(proposal.createdAt)} UTC
            </span>
          </div>
          <h3 className="mt-2 font-display text-lg font-medium leading-snug text-ink">{proposal.title}</h3>
          <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-ink-soft">{proposal.summary}</p>
        </div>
        {pending ? (
          <Badge tone="amber" className="shrink-0">
            <ShieldCheck size={12} /> Awaiting approval
          </Badge>
        ) : null}
      </div>

      {(proposal.originalCost !== null || proposal.optimizedCost !== null) && (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {proposal.originalCost !== null ? (
            <div className="rounded-xl bg-ivory px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Original cost</p>
              <p className="mt-1 text-sm font-semibold text-ink">{fmtMoney(proposal.originalCost)}</p>
            </div>
          ) : null}
          {proposal.budget !== null ? (
            <div className="rounded-xl bg-ivory px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Budget</p>
              <p className="mt-1 text-sm font-semibold text-ink">{fmtMoney(proposal.budget)}</p>
            </div>
          ) : null}
          <div className="rounded-xl bg-ivory px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              {proposal.kind === "procurement" ? "Procurement total" : "Optimized cost"}
            </p>
            <p className="mt-1 text-sm font-semibold text-ink">{fmtMoney(proposal.optimizedCost)}</p>
          </div>
          {proposal.savings !== null ? (
            <div className="rounded-xl bg-ivory px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Savings</p>
              <p className={cx("mt-1 text-sm font-semibold", proposal.savings > 0 ? "text-forest-600" : "text-muted")}>
                {proposal.savings > 0 ? fmtMoney(proposal.savings) : "—"}
              </p>
            </div>
          ) : null}
        </div>
      )}

      {proposal.kind === "budget_optimization" && proposal.meetsBudget !== null ? (
        <p className={cx("mt-3 rounded-xl px-3 py-2 text-xs leading-relaxed", proposal.meetsBudget ? "bg-[#e7efe6] text-[#2e6a4e]" : "bg-amber-soft text-ink-soft")}>
          {proposal.meetsBudget
            ? `Meets the budget${proposal.budget !== null && proposal.optimizedCost !== null ? ` with AED ${(proposal.budget - proposal.optimizedCost).toFixed(2)} headroom` : ""}.`
            : `Still AED ${(proposal.remainingOver ?? Math.max(0, (proposal.optimizedCost ?? 0) - (proposal.budget ?? 0))).toFixed(2)} above the budget — minimum service portions were not cut to force the target.`}
        </p>
      ) : null}

      {proposal.changes.length > 0 ? (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[560px] text-left text-xs">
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
              {proposal.changes.map((change) => (
                <tr key={change.recipeId} className="align-top">
                  <td className="px-3 py-2.5 font-medium text-ink">{change.recipeName}</td>
                  <td className="px-3 py-2.5 text-ink-soft">{change.fromPortions}</td>
                  <td className="px-3 py-2.5">
                    {mode === "edit" && pending ? (
                      <input
                        aria-label={`${change.recipeName} proposed portions`}
                        type="number"
                        min={0}
                        step={5}
                        className={`${inputClass} w-24 px-2 py-1 text-xs`}
                        value={portionEdits[change.recipeId] ?? String(change.toPortions)}
                        onChange={(event) => setPortionEdits((prev) => ({ ...prev, [change.recipeId]: event.target.value }))}
                      />
                    ) : (
                      <span className="font-semibold text-ink">{change.toPortions}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={cx("font-medium", change.toPortions < change.fromPortions ? "text-forest-600" : change.toPortions > change.fromPortions ? "text-navy-700" : "text-muted")}>
                      {change.toPortions - change.fromPortions > 0 ? "+" : ""}
                      {change.toPortions - change.fromPortions}
                    </span>
                  </td>
                  <td className="max-w-[340px] px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">{change.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {proposal.procurement ? (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead className="border-b border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">Ingredient</th>
                <th className="px-3 py-2 font-semibold">Quantity</th>
                <th className="px-3 py-2 font-semibold">Unit price</th>
                <th className="px-3 py-2 font-semibold">Cost</th>
                <th className="px-3 py-2 font-semibold">Supplier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {proposal.procurement.items.map((item) => {
                const qty = mode === "edit" && pending ? Number(itemEdits[item.ingredientId] ?? item.qty) : item.qty;
                return (
                  <tr key={item.ingredientId}>
                    <td className="px-3 py-2.5 font-medium text-ink">{item.name}</td>
                    <td className="px-3 py-2.5">
                      {mode === "edit" && pending ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            aria-label={`${item.name} quantity`}
                            type="number"
                            min={0}
                            step="any"
                            className={`${inputClass} w-24 px-2 py-1 text-xs`}
                            value={itemEdits[item.ingredientId] ?? String(item.qty)}
                            onChange={(event) => setItemEdits((prev) => ({ ...prev, [item.ingredientId]: event.target.value }))}
                          />
                          <span className="text-[11px] text-muted">{item.unit}</span>
                        </div>
                      ) : (
                        <span className="text-ink-soft">
                          {item.qty.toLocaleString("en-US", { maximumFractionDigits: 1 })} {item.unit}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-ink-soft">AED {item.unitPrice.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">AED {(Number.isFinite(qty) ? qty * item.unitPrice : item.cost).toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-ink-soft">{item.supplier}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="mt-4 rounded-xl bg-ivory px-3.5 py-3 text-[11px] leading-relaxed text-ink-soft">
        <p>
          <span className="font-semibold text-ink">Operational impact:</span> {proposal.operationalImpact}
        </p>
        {!compact ? (
          <p className="mt-1.5">
            <span className="font-semibold text-ink">Supporting data:</span> {proposal.why}
          </p>
        ) : null}
      </div>

      {!compact && proposal.notes.length > 0 ? (
        <details className="mt-3 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-soft">
          <summary className="cursor-pointer text-[11px] font-semibold text-ink">Calculation detail ({proposal.notes.length} steps)</summary>
          <ul className="mt-2 space-y-1.5">
            {proposal.notes.map((line, index) => (
              <li key={index} className="flex gap-2">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-navy-600" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {error ? <p className="mt-3 rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger" role="alert">{error}</p> : null}
      {message ? <p className="mt-3 rounded-xl border border-ok/20 bg-[#e7efe6] px-3 py-2 text-xs leading-relaxed text-[#2e6a4e]">{message}</p> : null}

      {pending ? (
        <div className="mt-4 border-t border-line pt-4">
          {mode === "view" ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={buttonClass("primary", "sm")} disabled={busy !== null} onClick={() => void send("approve")}>
                {busy === "approve" ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                Approve &amp; apply
              </button>
              <button type="button" className={buttonClass("secondary", "sm")} disabled={busy !== null} onClick={() => { setMode("edit"); setError(null); setMessage(null); }}>
                <Pencil size={13} /> Edit
              </button>
              <button type="button" className={buttonClass("secondary", "sm")} disabled={busy !== null} onClick={() => { setMode("reject"); setError(null); setMessage(null); }}>
                <X size={13} /> Reject
              </button>
              <span className="text-[11px] text-muted">
                Only an explicit manager action applies this proposal — it is recorded with your name.
              </span>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className={cx("mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-muted")} htmlFor={`note-${proposal.id}`}>
                  {mode === "edit" ? "Edit reason / decision note (optional)" : "Rejection note (optional)"}
                </label>
                <input
                  id={`note-${proposal.id}`}
                  className={inputClass}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder={mode === "edit" ? "e.g. Keep pancakes at 120 for the weekend group" : "e.g. Guest count is higher than forecast"}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {mode === "edit" ? (
                  <button type="button" className={buttonClass("primary", "sm")} disabled={busy !== null} onClick={() => void send("edit")}>
                    {busy === "edit" ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                    Save edits (stays pending)
                  </button>
                ) : (
                  <button type="button" className={buttonClass("danger", "sm")} disabled={busy !== null} onClick={() => void send("reject")}>
                    {busy === "reject" ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}
                    Confirm rejection
                  </button>
                )}
                <button type="button" className={buttonClass("ghost", "sm")} disabled={busy !== null} onClick={() => { setMode("view"); setError(null); }}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-4 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
          Decision record: {proposal.status} by {proposal.decidedBy ?? "—"}
          {proposal.decidedAt ? ` on ${fmtDate(proposal.decidedAt.slice(0, 10))} ${fmtTime(proposal.decidedAt)} UTC` : ""}
          {proposal.decisionNote ? ` — “${proposal.decisionNote}”` : ""}
        </p>
      )}
    </div>
  );
}
