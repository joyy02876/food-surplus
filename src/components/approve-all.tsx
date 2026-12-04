"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { sendJson } from "@/lib/client";

export function ApproveAllButton({
  dishes,
}: {
  dishes: Array<{ dishId: string; portions: number; dishName: string }>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (dishes.length === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c7d9ca] bg-[#e7efe6] px-3 py-1.5 text-xs font-medium text-[#2e6a4e]">
        <CheckCheck size={13} /> All six dishes approved for tonight
      </span>
    );
  }

  async function approveAll() {
    setBusy(true);
    setError(null);
    for (const dish of dishes) {
      const result = await sendJson("/api/plans", {
        dishId: dish.dishId,
        action: "approve",
        portions: dish.portions,
      });
      if (!result.ok) {
        setError(`${dish.dishName}: ${result.error ?? "could not be approved."}`);
        setBusy(false);
        router.refresh();
        return;
      }
    }
    setBusy(false);
    setDone(true);
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button className={buttonClass("primary", "md")} onClick={approveAll} disabled={busy || done}>
        <CheckCheck size={14} />
        {busy ? "Approving…" : done ? "Approved" : `Approve all ${dishes.length} changes`}
      </button>
      {error ? <p className="text-[11px] text-danger">{error}</p> : null}
    </div>
  );
}
