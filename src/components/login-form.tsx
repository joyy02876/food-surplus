"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Building2, Loader2, LockKeyhole, MapPin, ShieldCheck, UserPlus } from "lucide-react";
import { sendJson } from "@/lib/client";
import { Badge, Eyebrow, buttonClass, cx, inputClass, labelClass } from "@/components/ui";
import { RegisterForm } from "@/components/register-form";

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

type StartPath = "demo" | "new";

export function LoginForm({ accounts }: { accounts: DemoAccount[] }) {
  const router = useRouter();
  const [path, setPath] = useState<StartPath>("demo");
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

  const startTab = (active: boolean) =>
    cx(
      "rounded-2xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600",
      active
        ? "border-navy-800 bg-navy-800 text-ivory shadow-card"
        : "border-line bg-paper text-ink hover:border-navy-600/40 hover:bg-navy-50",
    );

  return (
    <div>
      <Eyebrow>Secure sign-in · competition demo</Eyebrow>
      <h2 className="mt-2 font-display text-[30px] font-medium leading-tight tracking-[-0.01em] text-ink">
        Try a demo hotel or start your own workspace
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        Two ways in. Sign in as one of the three existing demo hotels with a single click, or create a new account and
        enter your own hotel&apos;s data in a guided setup. Each hotel has its own isolated workspace — access is
        derived from your signed-in session, never from URL parameters.
      </p>

      <div role="tablist" aria-label="How to start" className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          role="tab"
          id="login-tab-demo"
          aria-selected={path === "demo"}
          aria-controls="login-panel-demo"
          className={startTab(path === "demo")}
          onClick={() => setPath("demo")}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Building2 size={15} /> Existing account
          </span>
          <span className={cx("mt-1 block text-[11px] leading-relaxed", path === "demo" ? "text-sage-100/80" : "text-muted")}>
            Sign in to one of the 3 demo hotels
          </span>
        </button>
        <button
          type="button"
          role="tab"
          id="login-tab-new"
          aria-selected={path === "new"}
          aria-controls="login-panel-new"
          className={startTab(path === "new")}
          onClick={() => setPath("new")}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <UserPlus size={15} /> New account
          </span>
          <span className={cx("mt-1 block text-[11px] leading-relaxed", path === "new" ? "text-sage-100/80" : "text-muted")}>
            Sign up and enter your own hotel&apos;s data
          </span>
        </button>
      </div>

      {path === "demo" ? (
        <div id="login-panel-demo" role="tabpanel" aria-labelledby="login-tab-demo" className="mt-6">
          <div className="flex items-center justify-between gap-3">
            <Eyebrow>Demo hotels — existing accounts</Eyebrow>
            <Badge tone="sage">3 hotels</Badge>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Fictional hotels seeded with 30 days of realistic history each. Pick a property to enter its workspace
            directly — one click signs you in as that hotel&apos;s manager, no password to type.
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

          <div className="mt-6 rounded-2xl border border-line bg-ivory/70 p-3.5">
            <p className="text-xs font-semibold text-ink">Or sign in with email &amp; password</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              For an account created earlier on this demo, including your own new hotel. The first demo manager is
              filled in so you can also start from here.
            </p>
            <form
              className="mt-3 space-y-3"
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
              <button type="submit" className={`${buttonClass("secondary")} w-full`} disabled={busy !== null}>
                {busy === "manual" ? <Loader2 size={15} className="animate-spin" /> : <LockKeyhole size={15} />}
                {busy === "manual" ? "Signing in…" : "Sign in"}
              </button>
            </form>
          </div>

          <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
            <ShieldCheck size={13} className="mt-0.5 shrink-0 text-forest-600" />
            Passwords are stored as salted scrypt hashes; sessions use an httpOnly cookie. This is a competition demo
            with sample data — do not enter real credentials.
          </p>
        </div>
      ) : (
        <div id="login-panel-new" role="tabpanel" aria-labelledby="login-tab-new" className="mt-6">
          <RegisterForm />
          <p className="mt-5 border-t border-line pt-4 text-center text-xs text-ink-soft">
            Already created a workspace?{" "}
            <button
              type="button"
              onClick={() => setPath("demo")}
              className="font-semibold text-navy-700 underline underline-offset-2 hover:text-navy-600"
            >
              Sign in
            </button>{" "}
            with your email and password.
          </p>
          <p className="mt-2 text-center text-[11px] text-muted">
            Prefer a dedicated page?{" "}
            <Link href="/register" className="underline underline-offset-2 hover:text-navy-700">
              Open the sign-up page
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
