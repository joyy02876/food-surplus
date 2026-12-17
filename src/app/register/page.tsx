import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DEMO_TODAY, fmtLongDate } from "@/lib/dates";
import { RegisterForm } from "@/components/register-form";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Create a workspace — FoodWise AI",
};

const STEPS = [
  { title: "Create your manager account", body: "Your hotel gets its own isolated workspace — separate logins, menus, finances and history." },
  { title: "Enter your hotel details", body: "A guided setup walks you through the profile, budgets, suppliers, ingredients and recipes." },
  { title: "Schedule your first services", body: "Set expected guests per meal, then record actual production in Waste Intelligence as days close." },
];

export default async function RegisterPage() {
  const auth = await getSessionUser();
  if (auth) redirect("/app");

  return (
    <div className="min-h-screen bg-ivory lg:grid lg:grid-cols-[1.05fr_1fr]">
      <section className="relative overflow-hidden bg-navy-950 px-6 py-10 text-ivory sm:px-10 lg:flex lg:flex-col lg:justify-between lg:px-14 lg:py-14">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-40 -top-40 h-[420px] w-[420px] rounded-full bg-navy-600/25 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-48 -left-24 h-[380px] w-[380px] rounded-full bg-forest-600/20 blur-3xl"
        />
        <div className="relative">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-ivory/10 ring-1 ring-inset ring-white/15">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-sage-200" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 21c-4.4-2.2-7-5.6-7-10.1V5.5C7.6 4.6 10 3.4 12 2c2 1.4 4.4 2.6 7 3.5v5.4c0 4.5-2.6 7.9-7 10.1Z" />
                <path d="M8.8 12.2c1.4-.2 2.4.5 3.2 2 .8-1.5 1.8-2.2 3.2-2" />
              </svg>
            </span>
            <div>
              <p className="font-display text-[22px] font-medium leading-6 tracking-tight">FoodWise AI</p>
              <p className="text-[10px] uppercase tracking-[0.2em] text-sage-200/75">Hotel food efficiency platform</p>
            </div>
          </div>

          <h1 className="mt-12 max-w-xl font-display text-[34px] font-medium leading-[1.1] tracking-[-0.015em] sm:text-[44px]">
            Set up your hotel&apos;s own workspace.
          </h1>
          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-sage-100/75">
            Create a manager account and FoodWise builds a new, private workspace for your property — then guides you
            through every detail it needs to forecast, plan and optimize.
          </p>

          <ol className="mt-10 hidden max-w-lg space-y-5 lg:block">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-3.5">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-sage-200/30 text-[11px] font-semibold text-sage-100">
                  {index + 1}
                </span>
                <div>
                  <p className="text-sm font-medium text-ivory">{step.title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-sage-100/70">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <p className="relative mt-10 text-[11px] leading-relaxed text-sage-300/60">
          Demo environment · {fmtLongDate(DEMO_TODAY)} · Anything you enter is stored only in this workspace&apos;s
          database. Currency: AED.
        </p>
      </section>

      <section className="flex items-center justify-center px-5 py-10 sm:px-10 lg:px-12">
        <div className="w-full max-w-[480px]">
          <RegisterForm />
          <p className="mt-5 text-center text-xs text-ink-soft">
            Already have a workspace?{" "}
            <Link href="/login" className="font-semibold text-navy-700 underline underline-offset-2 hover:text-navy-600">
              Sign in
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}
