"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Pencil, X } from "lucide-react";
import { Badge, Meter, buttonClass, cx, inputClass } from "@/components/ui";
import { sendJson } from "@/lib/client";
import { fmtAed, fmtKg } from "@/lib/format";
import { confidenceLabel } from "@/lib/forecast";

export interface RecommendationItem {
  dishId: string;
  dishName: string;
  habit: number;
  recommended: number;
  predicted: number;
  confidence: number;
  avoidedKg: number;
  avoidedCost: number;
  reasons: string[];
  decision?: { action: "approved" | "rejected"; portions?: number; actor?: string };
}

export function RecommendationCards({ items }: { items: RecommendationItem[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(dishId: string, action: "approve" | "reject", portions?: number) {
    setBusyId(dishId);
    setError(null);
    const result = await sendJson("/api/plans", { dishId, action, portions });
    setBusyId(null);
    if (!result.ok) {
      setError(result.error ?? "Could not save the decision.");
      return;
    }
    setEditingId(null);
    router.refresh();
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong bg-ivory/60 p-6 text-sm text-muted">
        No overproduction risk above the threshold for tonight. The agent will keep monitoring.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}

      {items.map((item) => {
        const approved = item.decision?.action === "approved";
        const rejected = item.decision?.action === "rejected";
        const priority = item.avoidedCost >= 500 ? "High priority" : "Medium priority";

        return (
          <article
            key={item.dishId}
            className={cx(
              "rounded-xl border p-4 transition-colors",
              approved
                ? "border-forest-700/25 bg-sage-50"
                : rejected
                  ? "border-line bg-ivory/70 opacity-80"
                  : "border-line bg-paper",
            )}
          >
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-ink">{item.dishName}</h3>
                  <Badge tone={priority === "High priority" ? "amber" : "sage"}>{priority}</Badge>
                  {approved ? <Badge tone="ok">Approved</Badge> : null}
                  {rejected ? <Badge tone="muted">Dismissed</Badge> : null}
                </div>
                <p className="mt-1 text-xs text-muted">
                  {item.habit} → <span className="font-semibold text-ink">{approved ? item.decision?.portions : item.recommended} portions</span>
                  <span className="mx-1.5">·</span>
                  approx. {fmtKg(item.avoidedKg)} surplus avoided
                  <span className="mx-1.5">·</span>
                  {fmtAed(item.avoidedCost)} est. cost avoided
                </p>
              </div>
              <div className="text-right">
                <span className="text-xs font-semibold text-ink">{item.confidence}%</span>
                <p className="text-[10px] uppercase tracking-[0.1em] text-muted">
                  {confidenceLabel(item.confidence)} confidence
                </p>
                <Meter value={item.confidence} className="mt-1 w-20" />
              </div>
            </header>

            <ul className="mt-3 space-y-1 text-xs leading-relaxed text-ink-soft">
              {item.reasons.slice(0, 2).map((reason) => (
                <li key={reason} className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-sage-300" />
                  {reason}
                </li>
              ))}
            </ul>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {approved ? (
                <>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-forest-700">
                    <Check size={13} /> Plan set by {item.decision?.actor ?? "manager"} — logged for learning.
                  </span>
                  <button
                    className={buttonClass("ghost", "sm")}
                    onClick={() => {
                      setEditingId(item.dishId);
                      setEditValue(String(item.decision?.portions ?? item.recommended));
                    }}
                  >
                    <Pencil size={12} /> Update
                  </button>
                </>
              ) : rejected ? (
                <button
                  className={buttonClass("secondary", "sm")}
                  disabled={busyId === item.dishId}
                  onClick={() => submit(item.dishId, "approve", item.recommended)}
                >
                  <Check size={12} /> Reconsider
                </button>
              ) : (
                <>
                  <button
                    className={buttonClass("primary", "sm")}
                    disabled={busyId === item.dishId}
                    onClick={() => submit(item.dishId, "approve", item.recommended)}
                  >
                    <Check size={13} /> Approve {item.recommended} portions
                  </button>
                  <button
                    className={buttonClass("secondary", "sm")}
                    onClick={() => {
                      setEditingId(item.dishId);
                      setEditValue(String(item.recommended));
                    }}
                  >
                    <Pencil size={12} /> Adjust
                  </button>
                  <button
                    className={buttonClass("ghost", "sm")}
                    disabled={busyId === item.dishId}
                    onClick={() => submit(item.dishId, "reject")}
                  >
                    <X size={12} /> Dismiss
                  </button>
                </>
              )}
            </div>

            {editingId === item.dishId ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-ivory/70 p-2.5">
                <label className="text-xs text-muted" htmlFor={`portions-${item.dishId}`}>
                  Portions for tonight
                </label>
                <input
                  id={`portions-${item.dishId}`}
                  type="number"
                  min={5}
                  max={2000}
                  value={editValue}
                  onChange={(event) => setEditValue(event.target.value)}
                  className={cx(inputClass, "h-9 w-24 py-1")}
                />
                <button
                  className={buttonClass("primary", "sm")}
                  disabled={busyId === item.dishId}
                  onClick={() => {
                    const value = Number(editValue);
                    if (!Number.isFinite(value) || value < 5 || value > 2000) {
                      setError("Portions must be between 5 and 2000.");
                      return;
                    }
                    submit(item.dishId, "approve", Math.round(value));
                  }}
                >
                  {busyId === item.dishId ? "Saving…" : "Save decision"}
                </button>
                <button className={buttonClass("ghost", "sm")} onClick={() => setEditingId(null)}>
                  Cancel
                </button>
              </div>
            ) : null}
          </article>
        );
      })}

      <p className="pt-1 text-[11px] leading-relaxed text-muted">
        Every approval is logged against the recommendation and its explanation. Nothing changes in kitchen
        records automatically.{" "}
        <a href="/app/predict" className="inline-flex items-center gap-0.5 font-medium text-forest-700 hover:underline">
          Open the full plan <ArrowRight size={11} />
        </a>
      </p>
    </div>
  );
}
