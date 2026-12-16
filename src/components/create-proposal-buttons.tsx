"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowUpRight, CheckCircle2, ClipboardPlus, Loader2 } from "lucide-react";
import { sendJson } from "@/lib/client";
import { buttonClass } from "@/components/ui";

export function CreateAdjustmentButton({
  date,
  mealType,
  guests,
  size = "md",
  label = "Draft production adjustment proposal",
}: {
  date: string;
  mealType: string;
  guests?: number;
  size?: "sm" | "md";
  label?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const create = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await sendJson("/api/proposals", { action: "create_adjustment", date, mealType, ...(guests ? { guests } : {}) });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Could not create the proposal.");
      return;
    }
    const data = result.data as { title?: string; status?: string };
    setDone(true);
    setMessage(`Pending proposal: ${data.title ?? "Production adjustment"}. Nothing changes until a manager approves it.`);
    router.refresh();
  };

  return (
    <div className="space-y-2">
      <button type="button" className={`${buttonClass("primary", size)} w-full sm:w-auto`} onClick={() => void create()} disabled={busy || done}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : done ? <CheckCircle2 size={14} /> : <ClipboardPlus size={14} />}
        {busy ? "Drafting proposal…" : done ? "Proposal drafted" : label}
      </button>
      {message ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-ok/20 bg-[#e7efe6] px-3 py-2 text-xs leading-relaxed text-[#2e6a4e]">
          <CheckCircle2 size={13} className="shrink-0" />
          <span>{message}</span>
          <Link href="/app/planning#proposals" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
            Review &amp; approve <ArrowUpRight size={12} />
          </Link>
        </p>
      ) : null}
      {error ? <p className="rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">{error}</p> : null}
    </div>
  );
}

export function CreateProcurementButton({
  date,
  size = "md",
}: {
  date?: string;
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const create = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await sendJson("/api/proposals", { action: "create_procurement", ...(date ? { date } : {}) });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Could not create the proposal.");
      return;
    }
    const data = result.data as { title?: string; summary?: string };
    setDone(true);
    setMessage(`Pending proposal: ${data.title ?? "Procurement list"}. Approving records the order list only — no supplier order or payment is placed.`);
    router.refresh();
  };

  return (
    <div className="space-y-2">
      <button type="button" className={buttonClass("primary", size)} onClick={() => void create()} disabled={busy || done}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : done ? <CheckCircle2 size={14} /> : <ClipboardPlus size={14} />}
        {busy ? "Drafting proposal…" : done ? "Proposal drafted" : "Draft procurement proposal"}
      </button>
      {message ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-ok/20 bg-[#e7efe6] px-3 py-2 text-xs leading-relaxed text-[#2e6a4e]">
          <CheckCircle2 size={13} className="shrink-0" />
          <span>{message}</span>
          <Link href="/app/planning#proposals" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
            Review &amp; approve <ArrowUpRight size={12} />
          </Link>
        </p>
      ) : null}
      {error ? <p className="rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">{error}</p> : null}
    </div>
  );
}
