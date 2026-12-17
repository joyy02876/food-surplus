import os from "node:os";
import Link from "next/link";
import { ArrowUpRight, Bot, Database, KeyRound, ServerCog, ShieldCheck } from "lucide-react";
import { requirePageUser } from "@/lib/auth";
import { dbLocation, getDb, isPersistent } from "@/lib/db";
import { blobStateEnabled } from "@/lib/state-sync";
import { DEMO_ACCOUNTS } from "@/lib/seed";
import { liveModeConfigured } from "@/lib/agent";
import { getSetupProgress, isCustomHotel } from "@/lib/onboarding";
import { DEMO_TODAY, fmtLongDate } from "@/lib/dates";
import { fmtAed, fmtNum } from "@/lib/format";
import { Badge, Card, DemoNote, buttonClass } from "@/components/ui";
import { SettingsForm } from "@/components/settings-form";

export const dynamic = "force-dynamic";

function count(db: Awaited<ReturnType<typeof getDb>>, table: string, hotelId?: string): number {
  const allowed = ["ingredients", "recipes", "suppliers", "services", "production", "plan_entries", "proposals", "agent_logs", "users", "activity"];
  if (!allowed.includes(table)) return 0;
  const row = hotelId
    ? (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE hotel_id = ?`).get(hotelId) as { n: number })
    : (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number });
  return row.n;
}

export default async function SettingsPage() {
  const { hotel, user } = await requirePageUser();
  const db = await getDb();
  const location = dbLocation();
  const persistent = isPersistent();
  const blobMode = blobStateEnabled();
  const durable = blobMode || (persistent && location !== ":memory:" && !location.startsWith(os.tmpdir()));
  const storage = blobMode
    ? {
        key: "blob-snapshot",
        label: "Shared snapshot in Vercel Blob",
        detail:
          "This deployment runs on serverless instances, each with its own SQLite file. Every change is written to a private Vercel Blob snapshot before the response is sent, and other instances load that snapshot on their next request — so registered workspaces, plans and approvals are shared across instances and survive cold starts.",
      }
    : location === ":memory:"
      ? { key: "memory", label: "In-memory SQLite", detail: "This instance could not write a database file, so data lives only in memory and resets when the server process restarts." }
      : location.startsWith(os.tmpdir())
        ? { key: "temp-file", label: "Temporary SQLite file", detail: "The workspace filesystem is read-only (typical on serverless hosting), so SQLite falls back to a temporary file inside this instance. It persists across page refreshes and requests handled by the same instance, but not across cold starts or across instances." }
        : { key: "local-file", label: "Local SQLite file (persistent)", detail: "Data is stored in a SQLite file inside the project folder and survives server restarts on this machine or a VM with a persistent disk." };
  const live = liveModeConfigured();

  const stats = [
    { label: "Ingredients", value: count(db, "ingredients", hotel.id) },
    { label: "Recipes", value: count(db, "recipes", hotel.id) },
    { label: "Suppliers", value: count(db, "suppliers", hotel.id) },
    { label: "Service records", value: count(db, "production", hotel.id) },
    { label: "Plan entries", value: count(db, "plan_entries", hotel.id) },
    { label: "Proposals", value: count(db, "proposals", hotel.id) },
    { label: "Assistant logs", value: count(db, "agent_logs", hotel.id) },
    { label: "Workspace users", value: count(db, "users", hotel.id) },
  ];
  const accounts = DEMO_ACCOUNTS.filter((account) => account.email === user.email || account.hotel === hotel.name);
  const custom = isCustomHotel(hotel);
  const setup = getSetupProgress(db, hotel);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-700">{hotel.name} · workspace settings</p>
        <h1 className="mt-1.5 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] text-ink">Settings</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">
          Budgets and the forecast safety buffer for this property, plus the signed-in workspace, seeded data and
          deployment details. Changes here affect only {hotel.name}.
        </p>
      </div>

      {custom ? (
        <DemoNote>
          Workspace created through registration · demo date {fmtLongDate(DEMO_TODAY)}. Everything shown in {hotel.name} is
          the data entered in Hotel setup — no seeded sample data.
        </DemoNote>
      ) : (
        <DemoNote>
          Demo date {fmtLongDate(DEMO_TODAY)}. All hotels, menus, suppliers, guests and history in this workspace are
          deterministic sample data generated for the demo.
        </DemoNote>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper px-5 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Hotel setup</p>
          <p className="mt-1 text-sm font-medium text-ink">
            {setup.completedAt ? "Setup complete" : "Setup in progress"}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
            {setup.counts.suppliers} supplier{setup.counts.suppliers === 1 ? "" : "s"} · {setup.counts.ingredients} ingredient
            {setup.counts.ingredients === 1 ? "" : "s"} · {setup.counts.recipes} recipe{setup.counts.recipes === 1 ? "" : "s"} ·{" "}
            {setup.counts.scheduledServices} scheduled service{setup.counts.scheduledServices === 1 ? "" : "s"} — edit the
            hotel profile, suppliers, ingredients, recipes or service schedule in the guide.
          </p>
        </div>
        <Link href="/app/setup" className={`${buttonClass("secondary", "md")} shrink-0`}>
          {setup.completedAt ? "Open hotel setup" : "Continue setup"} <ArrowUpRight size={14} />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Financial &amp; forecast settings</p>
              <h2 className="mt-1 font-display text-xl font-medium text-ink">Budgets and safety buffer</h2>
            </div>
            <Badge tone="navy">Scoped to {hotel.name}</Badge>
          </div>
          <div className="mt-4">
            <SettingsForm
              hotelName={hotel.name}
              dailyBudget={hotel.daily_budget}
              weeklyBudget={hotel.weekly_budget}
              bufferPct={hotel.buffer_pct}
            />
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Signed-in property</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">{hotel.name}</h2>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">City</dt>
                <dd className="font-medium text-ink">{hotel.city}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Rooms</dt>
                <dd className="font-medium text-ink">{hotel.rooms}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Scenario</dt>
                <dd className="text-right font-medium text-ink">{hotel.scenario_title}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Daily / weekly budget</dt>
                <dd className="font-medium text-ink">
                  {fmtAed(hotel.daily_budget, 0)} / {fmtAed(hotel.weekly_budget, 0)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Safety buffer</dt>
                <dd className="font-medium text-ink">{(hotel.buffer_pct * 100).toFixed(1)}%</dd>
              </div>
            </dl>
            <p className="mt-3 rounded-xl bg-ivory px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">{hotel.scenario_note}</p>

            <div className="mt-4 border-t border-line pt-4">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                <KeyRound size={12} /> Your session
              </p>
              <p className="mt-1.5 text-xs font-semibold text-ink">{user.name}</p>
              <p className="text-[11px] text-ink-soft">
                {user.role} · {user.email}
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                Passwords are stored only as salted scrypt hashes. Sessions are server-side records referenced by an
                httpOnly cookie; tenant scope is always derived from this session.
              </p>
            </div>
          </Card>

          <Card className="p-5">
            {accounts.length > 0 ? (
              <>
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                  <ShieldCheck size={12} /> Demo accounts
                </p>
                <h2 className="mt-1 font-display text-lg font-medium text-ink">Sign in as another property</h2>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
                  Sign out, then choose another hotel on the login screen. Each account sees only its own property.
                </p>
                <ul className="mt-3 space-y-2">
                  {accounts.map((account) => (
                    <li key={account.email} className="rounded-xl border border-line bg-ivory/70 px-3 py-2.5 text-[11px]">
                      <p className="font-semibold text-ink">
                        {account.hotel} <span className="font-normal text-muted">· {account.city} · {account.rooms} rooms</span>
                      </p>
                      <p className="mt-0.5 text-ink-soft">
                        {account.name} — {account.role}
                      </p>
                      <p className="mt-1 font-mono text-[10.5px] text-muted">
                        {account.email} · {account.password}
                      </p>
                    </li>
                  ))}
                </ul>
                <Link href="/app/assistant" className="mt-3 inline-block text-[11px] font-semibold text-navy-700 underline underline-offset-2 hover:text-navy-600">
                  Test tenant isolation with the assistant →
                </Link>
              </>
            ) : (
              <>
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                  <ShieldCheck size={12} /> Workspace access
                </p>
                <h2 className="mt-1 font-display text-lg font-medium text-ink">Private to {hotel.name}</h2>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
                  This workspace was created through registration and is separate from the seeded demo hotels. Only
                  accounts belonging to {hotel.name} can sign in to it — the demo properties and other registered hotels
                  cannot see its suppliers, recipes, plans or finances.
                </p>
                <Link href="/register" className="mt-3 inline-block text-[11px] font-semibold text-navy-700 underline underline-offset-2 hover:text-navy-600">
                  Create another workspace →
                </Link>
              </>
            )}
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
            <Database size={12} /> Data storage &amp; persistence
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl font-medium text-ink">{storage.label}</h2>
            <Badge tone={durable ? "ok" : "amber"}>
              {durable ? (blobMode ? "Synced across instances" : "Persistent on this host") : "Non-persistent across restarts"}
            </Badge>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-soft">{storage.detail}</p>
          <dl className="mt-3 space-y-1.5 text-[11px]">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Database engine</dt>
              <dd className="font-medium text-ink">SQLite (Node built-in node:sqlite)</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">File / location</dt>
              <dd className="max-w-[60%] truncate text-right font-mono text-[10.5px] text-ink-soft">{location}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Storage mode</dt>
              <dd className="font-medium text-ink">{storage.key}</dd>
            </div>
          </dl>
          <p className="mt-3 rounded-xl bg-ivory px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">
            <span className="font-semibold text-ink">Deployment note:</span>{" "}
            {blobMode
              ? "each serverless instance keeps its own SQLite file and syncs it through a private Vercel Blob snapshot (src/lib/state-sync.ts) — writes are pushed before the response is sent and pulled before the next request on any instance. Two writes made at the same instant on different instances can race (last write wins); for heavy multi-user traffic, run on a single host with a persistent disk or swap in a hosted database."
              : "serverless platforms with a read-only filesystem cannot keep a local SQLite file between cold starts or across regions. For a shared production deployment, run this app on a host with a persistent disk or swap the storage layer for a hosted database; the schema and engine are isolated in src/lib/db.ts."}
          </p>
        </Card>

        <Card className="p-5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
            <Bot size={12} /> AI service mode
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl font-medium text-ink">
              {live ? "Live AI configured" : "Deterministic tool engine"}
            </h2>
            <Badge tone={live ? "ok" : "sage"}>{live ? "Server-side key detected" : "No external model required"}</Badge>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-soft">
            {live
              ? "A model key is present in the server environment. The assistant sends your question plus tool definitions to the model; functions run on the server against this property's data only. If the provider fails, the deterministic engine answers with the same tools and marks the fallback."
              : "No AI key is configured, so the assistant runs a deterministic planner that chooses among the same 8 property-scoped tools. Add AI_API_KEY (or OPENAI_API_KEY), optionally AI_BASE_URL and AI_MODEL, to the server environment to enable live model routing. Keys are never exposed to the browser."}
          </p>
          <p className="mt-3 rounded-xl bg-ivory px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">
            <span className="font-semibold text-ink">AI guardrails:</span> max 4 tool steps per question, a 20-second
            timeout, answers logged per property, and no tool that can write to a plan, stock level or supplier order.
            Changes are only ever drafted as proposals for human approval.
          </p>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted">
            <ServerCog size={12} /> Environment variables: AI_API_KEY / OPENAI_API_KEY, AI_BASE_URL, AI_MODEL
          </p>
        </Card>
      </div>

      <Card className="p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">This property&apos;s data</p>
        <h2 className="mt-1 font-display text-xl font-medium text-ink">{hotel.name} workspace at a glance</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-xl bg-ivory px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">{stat.label}</p>
              <p className="mt-1 text-sm font-semibold text-ink">{fmtNum(stat.value)}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          Counts are live from the database and scoped to your signed-in property. Every other workspace has its own
          separate records.
        </p>
      </Card>
    </div>
  );
}
