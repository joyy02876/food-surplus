import Link from "next/link";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import { requirePageUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { loadSetupData } from "@/lib/onboarding";
import { DEMO_TODAY, fmtLongDate } from "@/lib/dates";
import { Badge, buttonClass } from "@/components/ui";
import { SetupWizard } from "@/components/setup-wizard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Hotel setup — FoodWise AI",
};

export default async function SetupPage() {
  const { hotel, user } = await requirePageUser();
  const db = await getDb();
  const data = loadSetupData(db, hotel);
  const completed = data.progress.completedAt;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-700">
            {hotel.name} · guided setup
          </p>
          <h1 className="mt-1.5 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] text-ink sm:text-[34px]">
            Set up your hotel workspace
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">
            Six short steps: tell FoodWise about the property and its budgets, then add the suppliers, ingredients and
            recipes your kitchen uses, and schedule the next four days of service. Everything you enter belongs only
            to {hotel.name} — and every screen in the workspace starts working from this data immediately.
          </p>
        </div>
        {completed ? (
          <Link href="/app" className={`${buttonClass("primary", "md")} shrink-0`}>
            Open dashboard <ArrowUpRight size={14} />
          </Link>
        ) : null}
      </div>

      {completed ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#c7d9ca] bg-[#e7efe6] px-4 py-3 text-xs leading-relaxed text-[#2e6a4e]">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>
            <span className="font-semibold">Setup complete.</span> This guide stays available so you can add more
            suppliers, ingredients, recipes or service days at any time.
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-navy-700/15 bg-navy-50 px-4 py-3 text-xs leading-relaxed text-navy-800">
          <Badge tone="navy">In progress</Badge>
          <span>
            Signed in as <span className="font-semibold">{user.name}</span> ({user.role}). Setup is saved step by step —
            you can leave and come back from Settings or the banner on the Overview.
          </span>
        </div>
      )}

      <SetupWizard data={data} today={DEMO_TODAY} todayLabel={fmtLongDate(DEMO_TODAY)} />
    </div>
  );
}
