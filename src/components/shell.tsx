"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  LayoutDashboard,
  Menu,
  RotateCcw,
  ScanLine,
  Sprout,
  TrendingUp,
  X,
} from "lucide-react";
import { cx } from "@/components/ui";

const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/predict", label: "AI predictions", icon: TrendingUp },
  { href: "/app/memory", label: "Waste memory", icon: BrainCircuit },
  { href: "/app/surplus", label: "Surplus detection", icon: ScanLine },
  { href: "/app/redistribution", label: "Redistribution", icon: Sprout },
  { href: "/app/analytics", label: "Analytics & impact", icon: BarChart3 },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active =
          item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cx(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors",
              active
                ? "bg-ivory/10 text-ivory ring-1 ring-inset ring-white/10"
                : "text-sage-100/75 hover:bg-white/5 hover:text-ivory",
            )}
          >
            <Icon size={16} strokeWidth={1.9} className={active ? "text-sage-200" : "text-sage-300/70"} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function Shell({
  children,
  todayLabel,
}: {
  children: React.ReactNode;
  todayLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  const pageTitle =
    NAV.find((item) =>
      item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href),
    )?.label ?? "Overview";

  const reset = async () => {
    const confirmed = window.confirm(
      "Reset the demo? Approved plans, new surplus records and requests return to the seeded starting state.",
    );
    if (!confirmed) return;
    setResetting(true);
    await fetch("/api/reset", { method: "POST" });
    setResetting(false);
    setOpen(false);
    router.refresh();
    router.push("/app");
  };

  return (
    <div className="min-h-screen bg-ivory lg:flex">
      <aside className="sticky top-0 hidden h-screen w-[258px] shrink-0 flex-col bg-forest-900 px-4 py-5 text-ivory lg:flex">
        <Link href="/" className="flex items-center gap-2.5 px-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-ivory/10 ring-1 ring-inset ring-white/10">
            <Sprout size={18} className="text-sage-200" />
          </span>
          <span>
            <span className="block font-display text-[17px] font-medium leading-5 tracking-tight">
              FoodWise
            </span>
            <span className="block text-[10px] uppercase tracking-[0.16em] text-sage-300/80">
              Operations demo
            </span>
          </span>
        </Link>

        <div className="mt-8 flex-1">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-sage-300/60">
            Workspace
          </p>
          <NavLinks />
        </div>

        <div className="space-y-3">
          <div className="rounded-xl bg-forest-800/70 p-3.5 ring-1 ring-inset ring-white/10">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-sage-300">
              Demo environment
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-sage-100/75">
              Marina View Hotel is fictional. All data and partners are simulated for this demo.
            </p>
            <button
              onClick={reset}
              disabled={resetting}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2.5 py-1 text-[11px] font-medium text-sage-100 transition hover:bg-white/10 disabled:opacity-50"
            >
              <RotateCcw size={12} />
              {resetting ? "Resetting…" : "Reset demo data"}
            </button>
          </div>
          <Link
            href="/partner"
            className="flex items-center justify-between rounded-xl border border-white/10 px-3 py-2.5 text-[13px] font-medium text-sage-100 transition hover:bg-white/5"
          >
            Partner portal
            <ArrowUpRight size={14} className="text-sage-300" />
          </Link>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-line/80 bg-ivory/90 backdrop-blur">
          <div className="mx-auto flex max-w-[1220px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-10">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setOpen(true)}
                className="grid h-9 w-9 place-items-center rounded-lg border border-line-strong bg-paper text-ink-soft lg:hidden"
                aria-label="Open navigation"
              >
                <Menu size={16} />
              </button>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                  Marina View Hotel <span className="font-normal normal-case tracking-normal">· demo business</span>
                </p>
                <p className="text-sm font-medium text-ink">
                  {pageTitle}
                  <span className="ml-2 hidden text-xs font-normal text-muted sm:inline">
                    {todayLabel} · Dinner service
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] font-medium text-muted sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-forest-600" />
                Demo data
              </span>
              <Link
                href="/partner"
                className="hidden rounded-full border border-line-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-sage-50 sm:inline-flex"
              >
                Partner view
              </Link>
              <button
                onClick={reset}
                disabled={resetting}
                className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink-soft transition hover:bg-sage-50 disabled:opacity-50"
              >
                <RotateCcw size={12} />
                <span className="hidden sm:inline">{resetting ? "Resetting…" : "Reset demo"}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1220px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{children}</main>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[280px] flex-col bg-forest-900 px-4 py-5 text-ivory shadow-xl">
            <div className="flex items-center justify-between px-2">
              <span className="flex items-center gap-2 font-display text-lg">
                <Sprout size={18} className="text-sage-200" /> FoodWise
              </span>
              <button
                onClick={() => setOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-lg text-sage-200 hover:bg-white/10"
                aria-label="Close navigation"
              >
                <X size={16} />
              </button>
            </div>
            <div className="mt-6 flex-1">
              <NavLinks onNavigate={() => setOpen(false)} />
            </div>
            <div className="space-y-3">
              <Link
                href="/partner"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between rounded-xl border border-white/10 px-3 py-2.5 text-sm text-sage-100"
              >
                Partner portal <ArrowUpRight size={14} />
              </Link>
              <button
                onClick={reset}
                className="flex w-full items-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-sm text-sage-100"
              >
                <RotateCcw size={14} /> Reset demo data
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
