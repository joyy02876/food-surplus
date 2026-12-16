"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut, RotateCcw, Save } from "lucide-react";
import { sendJson } from "@/lib/client";
import { fmtAed } from "@/lib/format";
import { buttonClass, inputClass, labelClass } from "@/components/ui";

export function SettingsForm({
  hotelName,
  dailyBudget,
  weeklyBudget,
  bufferPct,
}: {
  hotelName: string;
  dailyBudget: number;
  weeklyBudget: number;
  bufferPct: number;
}) {
  const router = useRouter();
  const [daily, setDaily] = useState(String(dailyBudget));
  const [weekly, setWeekly] = useState(String(weeklyBudget));
  const [buffer, setBuffer] = useState(String(Math.round(bufferPct * 1000) / 10));
  const [busy, setBusy] = useState<"save" | "reset" | "logout" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    setMessage(null);
    const dailyNum = Number(daily);
    const weeklyNum = Number(weekly);
    const bufferNum = Number(buffer);
    if (!Number.isFinite(dailyNum) || !Number.isFinite(weeklyNum) || !Number.isFinite(bufferNum)) {
      setError("Budgets and the safety buffer must be numbers.");
      return;
    }
    setBusy("save");
    const result = await sendJson("/api/settings", {
      dailyBudget: dailyNum,
      weeklyBudget: weeklyNum,
      bufferPct: bufferNum / 100,
    });
    setBusy(null);
    if (!result.ok) {
      setError(result.error ?? "Settings could not be saved.");
      return;
    }
    const data = result.data as { message?: string };
    setMessage(data.message ?? "Settings saved.");
    router.refresh();
  };

  const resetDemo = async () => {
    if (!window.confirm("Reset all demo data for every hotel? Saved edits, proposals, manual waste records, assistant logs and settings will be restored to the seeded sample data, and everyone will be signed out.")) {
      return;
    }
    setError(null);
    setMessage(null);
    setBusy("reset");
    const result = await sendJson("/api/settings", { action: "reset" });
    setBusy(null);
    if (!result.ok) {
      setError(result.error ?? "The demo could not be reset.");
      return;
    }
    router.replace("/login");
    router.refresh();
  };

  const signOut = async () => {
    setError(null);
    setBusy("logout");
    await sendJson("/api/logout", {});
    setBusy(null);
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className={labelClass} htmlFor="set-daily">
            Daily food budget ({fmtAed(Number(daily) || 0, 0)})
          </label>
          <input
            id="set-daily"
            type="number"
            min={100}
            max={10000000}
            step={50}
            className={inputClass}
            value={daily}
            onChange={(event) => {
              setDaily(event.target.value);
              setMessage(null);
            }}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="set-weekly">
            Weekly food budget ({fmtAed(Number(weekly) || 0, 0)})
          </label>
          <input
            id="set-weekly"
            type="number"
            min={500}
            max={50000000}
            step={250}
            className={inputClass}
            value={weekly}
            onChange={(event) => {
              setWeekly(event.target.value);
              setMessage(null);
            }}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="set-buffer">
            Forecast safety buffer (%)
          </label>
          <input
            id="set-buffer"
            type="number"
            min={0}
            max={50}
            step={0.5}
            className={inputClass}
            value={buffer}
            onChange={(event) => {
              setBuffer(event.target.value);
              setMessage(null);
            }}
          />
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            Recommended production = forecast consumption × (1 + buffer). 0–50%.
          </p>
        </div>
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
        <button type="button" className={buttonClass("primary", "md")} disabled={busy !== null} onClick={() => void save()}>
          {busy === "save" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          {busy === "save" ? "Saving…" : `Save settings for ${hotelName}`}
        </button>
        <button type="button" className={buttonClass("secondary", "md")} disabled={busy !== null} onClick={() => void signOut()}>
          {busy === "logout" ? <Loader2 size={14} className="animate-spin" /> : <LogOut size={14} />}
          Sign out
        </button>
      </div>

      <div className="rounded-2xl border border-danger/20 bg-danger-soft/50 p-4">
        <p className="text-xs font-semibold text-ink">Reset demo data</p>
        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-ink-soft">
          Restores every hotel to the seeded sample state: menus, plans, inventory, history, budgets, proposals and
          logs. Use this right before a presentation to get a clean workspace.
        </p>
        <button
          type="button"
          className={`${buttonClass("danger", "sm")} mt-3`}
          disabled={busy !== null}
          onClick={() => void resetDemo()}
        >
          {busy === "reset" ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
          {busy === "reset" ? "Resetting…" : "Reset all demo data"}
        </button>
      </div>
    </div>
  );
}
