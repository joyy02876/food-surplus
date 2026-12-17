"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Building2, Loader2, LockKeyhole, MapPin, ShieldCheck } from "lucide-react";
import { sendJson } from "@/lib/client";
import { Badge, Eyebrow, buttonClass, inputClass, labelClass } from "@/components/ui";

interface DemoAccount {
  hotel: string;
  city: string;
  rooms: number;
  scenario: string;
  scenarioNote: string;
  email: string;
  password: string;
  name: string;
  role: string;
}

export function LoginForm({ accounts }: { accounts: DemoAccount[] }) {
  const router = useRouter();
  const [email, setEmail] = useState(accounts[0]?.email ?? "");
  const [password, setPassword] = useState(accounts[0]?.password ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const signIn = async (key: string, credentials: { email: string; password: string }) => {
    setBusy(key);
    setError(null);
    const result = await sendJson("/api/login", credentials);
    if (!result.ok) {
      setBusy(null);
      setError(result.error ?? "Sign-in failed.");
      return;
    }
    router.replace("/app");
    router.refresh();
  };

  return (
    <div>
      <Eyebrow>Secure sign-in</Eyebrow>
      <h2 className="mt-2 font-display text-[30px] font-medium leading-tight tracking-[-0.01em] text-ink">
        Sign in to your property
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        Each hotel has its own isolated workspace, menu, inventory and financials. Access is derived from your
        signed-in session — never from URL parameters.
      </p>

      <form
        className="mt-6 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void signIn("manual", { email, password });
        }}
      >
        <div>
          <label className={labelClass} htmlFor="login-email">
            Work email
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="username"
            className={inputClass}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="manager@hotel.foodwise.demo"
            required
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            className={inputClass}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
            required
          />
        </div>
        {error ? (
          <p className="rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className={`${buttonClass("primary")} w-full`} disabled={busy !== null}>
          {busy === "manual" ? <Loader2 size={15} className="animate-spin" /> : <LockKeyhole size={15} />}
          {busy === "manual" ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <p className="mt-4 rounded-xl border border-line bg-ivory/70 px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
        New hotel or first time here?{" "}
        <Link href="/register" className="font-semibold text-navy-700 underline underline-offset-2 hover:text-navy-600">
          Create a workspace
        </Link>{" "}
        — register a manager account and the guided setup walks you through the hotel details, budgets, suppliers,
        ingredients and recipes.
      </p>

      <div className="mt-8">
        <div className="flex items-center justify-between gap-3">
          <Eyebrow>Demo accounts — sample data</Eyebrow>
          <Badge tone="sage">3 hotels</Badge>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Fictional hotels seeded with 30 days of realistic history each. Pick a property to enter its workspace
          directly.
        </p>
        <div className="mt-3 space-y-2.5">
          {accounts.map((account) => (
            <div
              key={account.email}
              className="rounded-2xl border border-line bg-paper p-3.5 transition-colors hover:border-navy-600/35"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                    <Building2 size={14} className="shrink-0 text-navy-700" />
                    {account.hotel}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={11} /> {account.city}
                    </span>
                    <span>· {account.rooms} rooms</span>
                    <span>· {account.role}</span>
                  </p>
                </div>
                <button
                  type="button"
                  className={buttonClass("secondary", "sm")}
                  disabled={busy !== null}
                  onClick={() => void signIn(account.email, { email: account.email, password: account.password })}
                >
                  {busy === account.email ? <Loader2 size={13} className="animate-spin" /> : null}
                  {busy === account.email ? "Signing in…" : "Sign in"}
                  {busy !== account.email ? <ArrowRight size={13} /> : null}
                </button>
              </div>
              <div className="mt-2.5 rounded-xl bg-ivory px-3 py-2 text-[11px] leading-relaxed text-ink-soft">
                <span className="font-semibold text-ink">{account.name}</span> · {account.scenario}
                <span className="block text-muted">{account.scenarioNote}</span>
              </div>
              <p className="mt-2 font-mono text-[10.5px] text-muted">
                {account.email} · {account.password}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
          <ShieldCheck size={13} className="mt-0.5 shrink-0 text-forest-600" />
          Passwords are stored as salted scrypt hashes; sessions use an httpOnly cookie. This is a competition demo with
          sample data — do not enter real credentials.
        </p>
      </div>
    </div>
  );
}
