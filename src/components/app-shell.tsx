"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Bot,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Recycle,
  Settings,
  TrendingUp,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { sendJson } from "@/lib/client";
import { cx } from "@/components/ui";

const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/forecasting", label: "Forecasting", icon: TrendingUp },
  { href: "/app/planning", label: "Meal Planning", icon: UtensilsCrossed },
  { href: "/app/inventory", label: "Inventory", icon: Package },
  { href: "/app/waste", label: "Waste Intelligence", icon: Recycle },
  { href: "/app/assistant", label: "AI Assistant", icon: Bot },
  { href: "/app/reports", label: "Reports", icon: FileText },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

export interface ShellHotel {
  name: string;
  city: string;
  rooms: number;
  scenarioTitle: string;
}

export interface ShellUser {
  name: string;
  role: string;
  email: string;
}

function Brand() {
  return (
    <Link href="/app" className="flex items-center gap-2.5 px-2">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-ivory/10 ring-1 ring-inset ring-white/15">
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] text-sage-200" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 21c-4.4-2.2-7-5.6-7-10.1V5.5C7.6 4.6 10 3.4 12 2c2 1.4 4.4 2.6 7 3.5v5.4c0 4.5-2.6 7.9-7 10.1Z" />
          <path d="M8.8 12.2c1.4-.2 2.4.5 3.2 2 .8-1.5 1.8-2.2 3.2-2" />
        </svg>
      </span>
      <span>
        <span className="block font-display text-[17px] font-medium leading-5 tracking-tight text-ivory">FoodWise AI</span>
        <span className="block text-[9.5px] uppercase tracking-[0.18em] text-sage-300/75">Food efficiency platform</span>
      </span>
    </Link>
  );
}

function HotelCard({ hotel }: { hotel: ShellHotel }) {
  return (
    <div className="rounded-xl bg-white/[0.06] p-3 ring-1 ring-inset ring-white/10">
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-sage-300/70">Signed-in property</p>
      <p className="mt-1 text-[13px] font-semibold leading-snug text-ivory">{hotel.name}</p>
      <p className="mt-0.5 text-[11px] text-sage-100/65">
        {hotel.city} · {hotel.rooms} rooms
      </p>
      <p className="mt-2 inline-flex rounded-full border border-sage-200/25 bg-sage-200/10 px-2 py-0.5 text-[10px] font-medium text-sage-100">
        {hotel.scenarioTitle}
      </p>
    </div>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label="Primary">
      {NAV.map((item) => {
        const active = item.href === "/app" ? pathname === "/app" : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors",
              active ? "bg-ivory/[0.12] text-ivory ring-1 ring-inset ring-white/10" : "text-sage-100/70 hover:bg-white/[0.06] hover:text-ivory",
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

export function AppShell({
  hotel,
  user,
  todayLabel,
  children,
}: {
  hotel: ShellHotel;
  user: ShellUser;
  todayLabel: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const pageTitle = NAV.find((item) => (item.href === "/app" ? pathname === "/app" : pathname === item.href || pathname.startsWith(`${item.href}/`)))?.label ?? "Overview";

  const logout = async () => {
    setBusy("logout");
    await sendJson("/api/logout");
    router.replace("/login");
    router.refresh();
  };

  const switchProperty = async () => {
    setBusy("switch");
    await sendJson("/api/logout");
    router.replace("/login");
    router.refresh();
  };

  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("");

  return (
    <div className="min-h-screen bg-ivory lg:flex">
      <aside className="sticky top-0 hidden h-screen w-[262px] shrink-0 flex-col bg-navy-950 px-4 py-5 text-ivory lg:flex">
        <Brand />
        <div className="mt-6">
          <HotelCard hotel={hotel} />
        </div>
        <div className="mt-6 flex-1 overflow-y-auto">
          <p className="px-3 pb-2 text-[9.5px] font-semibold uppercase tracking-[0.2em] text-sage-300/55">Workspace</p>
          <NavLinks />
        </div>
        <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2.5 px-1">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sage-200/15 text-[11px] font-semibold text-sage-100 ring-1 ring-inset ring-white/10">
              {initials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-ivory">{user.name}</p>
              <p className="truncate text-[10.5px] text-sage-100/60">{user.role}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void switchProperty()}
              disabled={busy !== null}
              className="rounded-lg border border-white/10 px-2 py-1.5 text-[11px] font-medium text-sage-100/85 transition hover:bg-white/[0.07] disabled:opacity-50"
            >
              {busy === "switch" ? "Switching…" : "Switch property"}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              disabled={busy !== null}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 px-2 py-1.5 text-[11px] font-medium text-sage-100/85 transition hover:bg-white/[0.07] disabled:opacity-50"
            >
              <LogOut size={12} />
              {busy === "logout" ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-line/80 bg-ivory/92 backdrop-blur">
          <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-9">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line-strong bg-paper text-ink-soft lg:hidden"
                aria-label="Open navigation"
              >
                <Menu size={16} />
              </button>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.13em] text-navy-800">
                  <span className="truncate">{hotel.name}</span>
                  <span className="hidden font-normal normal-case tracking-normal text-muted sm:inline">· {hotel.city}</span>
                </p>
                <p className="truncate text-sm font-medium text-ink">
                  {pageTitle}
                  <span className="ml-2 hidden text-xs font-normal text-muted sm:inline">{todayLabel}</span>
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] font-medium text-muted sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-forest-600" />
                Demo data
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] font-medium text-ink-soft lg:hidden">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-navy-100 text-[9px] font-semibold text-navy-800">{initials}</span>
                <span className="max-w-[110px] truncate">{user.name}</span>
              </span>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-9 lg:py-8">{children}</main>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-navy-950/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[284px] flex-col overflow-y-auto bg-navy-950 px-4 py-5 text-ivory shadow-xl">
            <div className="flex items-center justify-between px-2">
              <Brand />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-lg text-sage-200 hover:bg-white/10"
                aria-label="Close navigation"
              >
                <X size={16} />
              </button>
            </div>
            <div className="mt-5">
              <HotelCard hotel={hotel} />
            </div>
            <div className="mt-5 flex-1">
              <NavLinks onNavigate={() => setOpen(false)} />
            </div>
            <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
              <p className="px-1 text-xs text-sage-100/75">
                {user.name} · {user.role}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void switchProperty()}
                  className="rounded-lg border border-white/10 px-2 py-2 text-[11px] font-medium text-sage-100/85"
                >
                  Switch property
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 px-2 py-2 text-[11px] font-medium text-sage-100/85"
                >
                  <LogOut size={12} /> Sign out
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
