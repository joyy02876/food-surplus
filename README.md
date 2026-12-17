# FoodWise AI — Hotel Food Efficiency Platform

A multi-tenant hotel food-efficiency workspace built for the **Dubai AI Agent Competition**:
demand forecasting, meal planning, inventory and procurement, waste intelligence, budget-aware
menu optimization and an AI assistant that works through audited server-side tools — with a
manager approving every change before it touches a plan.

Three fictional hotels run side by side in one deployment, each with its own login, menus, recipes,
ingredients, suppliers, 30 days of service history, budgets, forecasts and AI context. All data is
deterministic sample data, clearly labelled in the UI. Currency: AED. The demo date is fixed at
**Friday 4 December 2026** (`DEMO_TODAY`) so the numbers are reproducible.

You can also **create your own hotel workspace**: `/register` (linked from the login page as
"Create a workspace") builds a brand-new, isolated tenant with no seeded data and opens a six-step
manager setup wizard — hotel profile and budgets, suppliers, ingredients, recipes and menu, the
next four days of service, then a review — after which the whole workspace works from the data you
entered.

---

## Demo accounts

| Hotel | Scenario | Manager | Email | Password |
| --- | --- | --- | --- | --- |
| **Al Noor Grand Hotel** (Dubai, 320 rooms) | Repeated breakfast overproduction (pancakes & eggs) | Layla Mansour, F&B Manager | `manager@alnoor.foodwise.demo` | `alnoor-demo` |
| **Marina Pearl Resort** (Dubai, 180 rooms) | Fluctuating occupancy between weekdays and weekends | Omar Haddad, Operations Manager | `manager@marina.foodwise.demo` | `marina-demo` |
| **Desert Bloom Retreat** (Al Ain, 90 rooms) | Tight food budget, price pressure, inventory constraints | Noura Al Suwaidi, General Manager | `manager@desert.foodwise.demo` | `desert-demo` |

The login page lets you enter any of the three workspaces with one click. Each account only ever
sees its own hotel.

**Create your own workspace** — click **Create a workspace** on the login page (or open
`/register`). Enter the hotel name, city, rooms, your name, email and password, and FoodWise
creates a new isolated hotel tenant (`h-custom-…`) with its own manager account, signs you in, and
takes you to **Hotel setup** (`/app/setup`), a guided six-step wizard:

1. **Hotel profile & budgets** — name, city, rooms, optional workspace label and note, daily and
   weekly food budgets, forecast safety buffer.
2. **Suppliers** — name, city and lead time (0–14 days) for each supplier you buy from.
3. **Ingredients** — name, category, unit (kg, L, pcs, g, ml), unit price, stock on hand, reorder
   point, supplier and expiry date.
4. **Recipes & menu** — Breakfast/Lunch/Dinner recipe with a course and ingredient lines
   (quantity per portion); the cost per portion is calculated live from your ingredient prices.
5. **Service schedule** — expected guests for Breakfast, Lunch and Dinner on the next four days
   (`2026-12-04` → `2026-12-07`); a blank or 0 cell removes that service.
6. **Review & finish** — checklist of what is complete, what is missing, and what happens next;
   **Complete setup & open dashboard** marks setup done and opens the workspace (you can also
   open the dashboard without finishing — the Overview keeps a "Finish setting up" reminder).

Every step is saved through `POST /api/setup` (actions `profile`, `add_supplier`,
`delete_supplier`, `add_ingredient`, `delete_ingredient`, `add_recipe`, `delete_recipe`,
`schedule`, `complete`) and stays editable afterwards from Settings → Hotel setup. A new workspace
starts with **no history**: Forecasting reports "not enough history" until at least two closed
services exist per meal, and you build that history by recording actual produced / consumed /
discarded portions in Waste Intelligence. Inventory, Meal Planning, the budget optimizer and the
assistant work from your recipes, prices, stock and schedule as soon as you enter them. Registered
hotels are fully isolated: they never see the demo hotels' data and the demo hotels never see
theirs.

---

## What is implemented

Sidebar (exactly): **Overview · Forecasting · Meal Planning · Inventory · Waste Intelligence ·
AI Assistant · Reports · Settings**. The signed-in hotel is always visible in the sidebar.

- **Overview** — today's expected guests, planned portions and cost, daily budget, forecasted
  production, expected surplus, estimated waste cost, planned vs actual expenditure and food
  efficiency, plus weekly consumption and waste trend charts, budget vs expenditure chart, meal
  performance, ingredient alerts and rule-based AI recommendations. Every number is computed live
  from the database for the signed-in hotel.
- **Forecasting** — transparent weighted algorithm per meal service: recency weights over the last
  10 closed services, weekday factor when at least 2 same-weekday services exist (blended 60/40),
  guest-count estimate or override, configurable safety buffer, recommended production =
  `ceil5(forecast consumption × (1 + buffer))`. Shows forecast portions, recommended production,
  expected surplus, historical comparison, confidence, data quality, reasons, dish-level table and
  a clear "not enough history" state instead of invented numbers.
- **Meal Planning** — Breakfast / Lunch / Dinner for today and the next three days: edit guest
  count and portions per dish, see cost per portion, line costs, service total, cost per guest,
  share of daily budget and aggregated ingredient requirements before saving. Below it sits the
  **budget-aware menu optimizer** and the proposals panel. Legacy forecast-based "Produce" button
  drafts a production-adjustment proposal.
- **Inventory** — ingredient register (name, category, stock, reorder point, unit price, supplier,
  lead time, expiry, required quantity for the next 4 days, shortage, purchase quantity/cost,
  status), expiry alerts (≤ 3 days), stock health summary, supplier-grouped procurement plan and
  a "create procurement list" action. Expired stock is excluded from usable cover; ingredients
  with sufficient stock are never purchased.
- **Waste Intelligence** — 7/14/30-day analysis: portions produced, surplus, discarded, usable
  surplus, food efficiency, wasted-food cost, preventable waste, category chart, recurring
  patterns, highest-waste dishes, recommended production adjustments, historical comparison, and a
  form to record actual service data (produced / consumed / discarded), labelled manual entries.
  Surplus = produced − consumed; usable surplus and discarded waste are reported separately.
- **AI Assistant** — natural-language questions answered through exactly eight server-side tools;
  deterministic fallback engine when no AI key is configured (clearly labelled), or live model
  routing when a key is present, with automatic fallback if the provider is unavailable. Tool
  trace under each answer, clarification questions on ambiguous input, one-click example
  questions, per-property history.
- **Reports** — daily food performance, weekly food waste, monthly expenditure, ingredient usage,
  budget performance, food efficiency trend chart, proposal & approval history, AI assistant
  history and audit trail; CSV export for each report.
- **Settings** — daily/weekly budget and forecast safety buffer (scoped to the signed-in hotel),
  signed-in property card, demo accounts, live data counts, storage & persistence status, AI mode
  and guardrails, sign out, reset demo data. Includes a **Hotel setup** summary card linking back to
  the guided setup wizard; for registered workspaces the demo-accounts card is replaced by a
  "Private to {hotel}" access note.
- **Self-service registration & manager onboarding** — `/register` creates a brand-new isolated
  hotel tenant plus a General Manager account (scrypt-hashed password, duplicate-email rejection,
  validation on every field) and redirects straight to `/app/setup`, the six-step guided setup
  wizard described under *Demo accounts* above. The Overview shows a "Finish setting up" banner
  until setup is completed; validated rules protect data integrity (a supplier with ingredients, an
  ingredient used by a recipe, or a recipe with recorded service history cannot be deleted).
- **Human-in-the-loop approval** — menu changes, production adjustments, procurement lists and
  budget optimizations are only ever drafted as proposals. Each proposal shows what changes, why,
  financial impact, operational impact and supporting calculation detail, with **Approve / Edit /
  Reject**. Only an explicit manager action mutates the plan; the decision, decider, timestamp and
  note are recorded. No supplier ordering, payment or autonomous purchasing exists anywhere.

---

## Architecture

- **Next.js 16 App Router** (React 19, TypeScript, Tailwind CSS v4, Recharts, lucide-react). No
  external database or cloud dependency is required (an optional private Vercel Blob store syncs
  the SQLite snapshot across serverless instances — see Persistence model).
- **SQLite via Node's built-in `node:sqlite`** (`DatabaseSync`), accessed only from server code.
- **Server-side sessions**: passwords hashed with `scrypt` + per-user 16-byte salt and compared
  with `timingSafeEqual`; session tokens are 32 random bytes, stored only as SHA-256 hashes in
  `sessions`, sent in an `httpOnly`, `SameSite=Lax` cookie (adds `Secure` behind HTTPS) signed with
  HMAC-SHA256 (`FW_SESSION_SECRET` env, with a demo fallback). On a single instance every request
  is validated against the `sessions` row and logout revokes it via `session_revocations`. On
  multi-instance serverless hosting, where a page may run on an instance that never saw the login,
  the signed cookie is additionally verified and bound to the (deterministically seeded) user id.
  Tenant scope is always derived from the session/user record — never from a URL or request
  parameter.
- **Single source of truth for numbers**: all figures come from synchronous engine modules over
  the database; UI pages are server components that call the same engines the API routes use.

```
src/lib/
  db.ts              connection, schema, seed-if-empty, reset, storage location helpers
  seed.ts            deterministic 3-hotel seed (hotels, users, suppliers, ingredients,
                     recipes, 30 closed days + scheduled services, plan entries, history)
  auth.ts            scrypt hashing, sessions, cookies, requireApiUser / requirePageUser
  dates.ts           demo date, ISO date helpers, meal types
  costing.ts         recipe cost roll-up from ingredient prices, ingredient needs, rounding
  forecast.ts        weighted demand forecast per service and per dish
  inventory.ts       requirements vs usable stock, expiry, shortages, procurement plan
  waste.ts           waste/surplus analysis, patterns, category breakdown, manual records
  optimizer.ts       budget-aware menu optimization with service floors
  overview.ts        dashboard aggregates
  recommendations.ts rule-based recommendations
  reports.ts         daily / weekly / monthly / usage / budget / efficiency / history report data
  proposals.ts       proposal drafting, editing, approval, rejection, plan application
  agent.ts           8 tool definitions, deterministic router, live model loop, logging
  onboarding.ts      setup dates, ingredient categories/units, recipe courses, setup progress,
                     loadSetupData for the guided setup wizard
  state-sync.ts      serverless shared-state sync: pulls/pushes a private Vercel Blob SQLite
                     snapshot per request (active when VERCEL=1 + BLOB_READ_WRITE_TOKEN)
  proposal-view.ts   payload -> display model for proposal cards
  api.ts, client.ts  request validation / JSON response helpers (server / browser)
src/app/
  login/             sign-in page
  register/          self-service workspace registration page (new hotel + manager account)
  app/               authenticated workspace: layout + 8 sidebar pages + setup/ (guided wizard)
  api/               login, logout, register, setup, forecast, optimize, plan, proposals, waste,
                     agent, settings, export, health
src/components/      shell, charts, plan editor, optimizer panel, proposal card, waste form,
                     assistant chat, settings form, login form, register form, setup wizard,
                     UI primitives
scripts/             acceptance.mjs, onboarding-check.mjs, engine-checks.mts, ai-fallback-check.mjs
```

Legacy paths from the earlier single-hotel prototype (`/app/predict`, `/app/surplus`,
`/app/redistribution`, `/app/analytics`, `/app/memory`, `/partner`) redirect to `/app` or `/login`.

### Persistence model

At startup `getDb()` chooses, in order: `data/foodwise.db` (default, inside the project) →
`os.tmpdir()/foodwise-demo.db` when the workspace filesystem is read-only → `:memory:`. On a normal
machine, Docker container or VM with a disk, data persists across restarts. On serverless hosting
with a read-only filesystem, each instance gets its own temporary SQLite file. When a private
Vercel Blob store is linked (the `BLOB_READ_WRITE_TOKEN` env var is present and `VERCEL=1`), the app
switches to **shared snapshot mode** (`src/lib/state-sync.ts`): every instance pulls the latest
SQLite snapshot from the blob at the start of each request (conditional GET — the body is only
downloaded when the ETag changed), and the instance that handled a mutating API call pushes a fresh
`VACUUM INTO` snapshot before its response is sent. Registered workspaces, plan approvals, waste
records and logged-out sessions therefore stay consistent across instances and survive cold starts.
Two writes made at the same instant on different instances can race (last write wins) — fine for a
demo, not for heavy multi-user traffic; without the Blob token the app falls back to the
per-instance temp file. The Settings page and `/api/health` state which mode is active
(`blob-snapshot`, `local-file`, `temp-file` or `memory`). The schema and engine are isolated in
`src/lib/db.ts`, so a hosted database can replace SQLite without touching the engines.

---

## Database structure

| Table | Key columns | Purpose |
| --- | --- | --- |
| `hotels` | `id` PK, `name`, `city`, `rooms`, `scenario_*`, `daily_budget`, `weekly_budget`, `buffer_pct` | Tenants and their financial/forecast settings |
| `users` | `id` PK, `hotel_id`, `email` UNIQUE, `name`, `role`, `password_hash`, `password_salt` | Managers; scrypt hash (128 hex) + 16-byte salt |
| `sessions` | `token_hash` PK (SHA-256 hex), `user_id`, `expires_at`, `created_at` | Server-side sessions (7-day TTL) |
| `session_revocations` | `token_hash` PK, `revoked_at` | Logged-out sessions, checked before accepting a signed cookie without a session row |
| `hotel_setup` | `hotel_id` PK, `completed_at` | Present once a workspace has completed the guided setup (seeded demo hotels are pre-filled as complete; registered hotels get a row when the manager clicks "Complete setup") |
| `suppliers` | `id` PK, `hotel_id`, `name`, `city`, `lead_days` | 5 suppliers per hotel |
| `ingredients` | `id` PK, `hotel_id`, `name`, `category`, `unit`, `stock_qty`, `unit_price`, `supplier_id`, `expires_on`, `min_stock` | 60 per hotel |
| `recipes` | `id` PK, `hotel_id`, `name`, `meal_type`, `course`, `note` | 18 / 16 / 15 recipes per hotel |
| `recipe_items` | (`recipe_id`, `ingredient_id`) PK, `qty` | Recipe → ingredient bill of materials (cost roll-up) |
| `services` | `id` PK, `hotel_id`, `date`, `meal_type`, `expected_guests`, `actual_guests`, `status` | One row per meal service; `closed` history + `scheduled` future |
| `production` | `id` PK, `hotel_id`, `service_id`, `date`, `meal_type`, `recipe_id`, `guests`, `produced`, `consumed`, `discarded`, `source`, `note`, `created_at` | Per-dish service records (`seed` history or `manual` entries) |
| `plan_entries` | `id` PK, `hotel_id`, `date`, `meal_type`, `recipe_id`, `guests`, `portions`, `updated_at`, `updated_by` | Saved meal plans for scheduled services |
| `proposals` | `id` PK, `hotel_id`, `kind`, `title`, `summary`, `why`, `payload` JSON, `original_cost`, `optimized_cost`, `savings`, `status`, `created_at`, `decided_at`, `decided_by`, `decision_note` | Human-approval queue and decision record |
| `agent_logs` | `id` PK, `hotel_id`, `user_id`, `question`, `tools` JSON, `answer`, `mode`, `created_at` | Per-property assistant history |
| `activity` | `id` PK, `hotel_id`, `at`, `kind`, `text` | Audit trail shown in Reports |

Every hotel-owned row carries `hotel_id`; all queries filter by the session's hotel id, and
cross-tenant ids return 404/400. Indexes exist on `production(hotel_id, date)`,
`plan_entries(hotel_id, date)` and `proposals(hotel_id)`.

Seed consistency: 30 closed days per hotel (2026-11-04 → 2026-12-03) plus scheduled services for
2026-12-04 → 2026-12-07 and saved plans for the following three days; every record satisfies
`consumed ≤ produced`, `surplus = produced − consumed`, `discarded ≤ surplus`; costs are always
computed from recipe bills of materials and current ingredient unit prices; budgets are set per
hotel and all expenditure figures come from those real recipe costs.

---

## Forecasting, waste and optimization logic

- **Forecast** (`forecast.ts`): the last 10 closed services before the target date are weighted
  `max(0.55, 1 − 0.06·i)` (newest = 1.00, oldest = 0.55) to get a base consumption rate per guest;
  when at least 2 services on the same weekday exist, the weekday rate is blended 60/40 with the
  recency-weighted rate (otherwise the factor is 1.00 and the reason is stated). Guests come from
  the request or from same-weekday history. Forecast consumption = guests × rate;
  `recommendedProduction = ceil5(consumption × (1 + buffer))`; expected surplus = recommended −
  forecast consumption. Fewer than 2 closed services → no number is recommended and the warning
  explains why. Confidence reflects sample size and weekday matching.
- **Waste** (`waste.ts`): surplus is not waste. Surplus = produced − consumed; waste % = discarded ÷
  produced (the manual record form computes it from the discarded quantity as well); usable surplus
  = surplus − discarded; costs = portions × recipe cost per portion. Preventable waste, recurring
  patterns (repeated high-surplus dishes across services), category shares and week-over-week
  comparisons are all derived from stored `production` rows.
- **Inventory** (`inventory.ts`): required quantities roll up the saved plans (or the forecast
  recommendation when no plan exists) over the next 4 days; usable stock excludes expired stock;
  `shortage = max(0, required − usable)`; purchase quantities round up to pack-friendly units and
  are priced from the ingredient register; an item is only purchased when usable stock is
  insufficient, and expired stock always triggers a full replacement purchase. Expiring (≤ 3 days)
  and low-stock alerts are reported separately.
- **Budget-aware optimization** (`optimizer.ts`): baseline = saved plan scaled to the requested
  guest count (or forecast recommendations when nothing is saved); original cost = Σ portions ×
  recipe cost per portion. Service floor per dish = `floor5(guests × historicalRate × 0.85)` (never
  above the baseline, because the optimizer only cuts). If over budget: (1) right-size overestimated
  production down to `max(floor, forecast recommendation + buffer)`; (2) substitute expensive dishes
  with a cheaper same-course recipe from the hotel's menu (at least 3% cheaper, capacity capped at
  +50% of the alternative's forecast target, portions conserved); (3) trim optional Side/Dessert
  portions above their floors. If the budget still cannot be met it returns `meetsBudget: false`,
  `remainingOver` and leaves floors untouched. The optimizer is pure simulation: it never writes to
  the database; the UI can turn the result into a proposal for approval.

---

## AI agent: tools and behaviour

Exactly eight tools, every one scoped to the signed-in user's hotel id from the session:

| Tool | What it returns |
| --- | --- |
| `get_hotel_overview` | Expected guests, planned portions/cost, daily budget, waste estimate, alerts, recommendations |
| `forecast_meal_demand` | Weighted forecast + recommended production for a meal/date, with reasons, confidence, history |
| `calculate_food_surplus` | Surplus/waste over the N most recent closed days: produced, consumed, discarded, costs, patterns |
| `analyze_inventory` | Requirements vs usable stock, shortages, purchase list with costs/suppliers, expiry alerts |
| `calculate_meal_cost` | Real meal cost from current ingredient prices and the saved plan (or forecast), per guest |
| `optimize_menu_budget` | Runs the budget optimizer and drafts a pending proposal (never applies it) |
| `generate_recommendations` | Rule-based recommendations grounded in this hotel's waste, budget, forecast and stock |
| `get_historical_performance` | Efficiency, waste %, expenditure, per-meal performance for the last N days vs previous N |

- **Routing**: when `AI_API_KEY` (or `OPENAI_API_KEY`) is set on the server, the question plus tool
  definitions go to the model at `AI_BASE_URL` (default `https://api.openai.com/v1`) using
  `AI_MODEL` (default `gpt-4o-mini`); the model can only act by emitting tool calls, which run on
  the server. Without a key, a deterministic planner selects among the same tools and says so in
  the UI and in a caveat on every answer. If the provider errors or times out, the deterministic
  engine answers and the caveat names the failure.
- **Guardrails**: max 4 tool steps per question, 20-second timeout, no tool can write to a plan,
  stock level or supplier order — `optimize_menu_budget` only drafts a proposal. Ambiguous or
  incomplete questions ("How much food should we prepare?", "Optimize the menu for guests") return
  a clarifying question with zero tool calls. Questions over 1,000 characters or blank are
  rejected with HTTP 400. Keys stay in server environment variables and are never included in HTML,
  JSON responses or client bundles.
- **Honesty**: answers quote the engine outputs; the deterministic engine never invents prices,
  stock, guest counts, waste percentages or savings. Non-AED currency in a question is disclosed
  as being treated as AED.

---

## Acceptance tests and results

Four runnable scripts live in `scripts/`:

| Script | What it covers | Result |
| --- | --- | --- |
| `node scripts/acceptance.mjs main` then (after a server restart) `node scripts/acceptance.mjs persist` | 10 acceptance tests over real HTTP + SQLite inspection: isolation, forecasting, waste, inventory, optimizer, agent routing, clarification, approval gating, persistence, error handling, plus page/UI rendering | **153 + 8 checks passed, 0 failed** |
| `node scripts/onboarding-check.mjs` | Self-service registration + guided manager setup over HTTP + SQLite: form validation, tenant creation (hashed password, custom scenario, zero seeded rows), every `POST /api/setup` action and its rejection rules, all 9 pages rendering on an empty and a populated workspace, isolation against the demo hotels (forged `hotelId`, sibling setup/settings pages), optimizer/plan/agent on the new tenant, setup completion, delete protection, logout, and full workspace cleanup | **99 checks passed, 0 failed** |
| `npx -y tsx@4 scripts/engine-checks.mts` | Engine-level checks on a throwaway DB copy: expired-stock exclusion, insufficient-data behaviour, weekday skip disclosure, optimizer invariants over a 216-case grid (3 hotels × 3 meals × 2 dates × 3 guest counts × 4 budgets) | **18 checks passed, 0 failed; 216/216 grid cases consistent** |
| `node scripts/ai-fallback-check.mjs` (app started with a key pointing at a dead endpoint) | Live-AI-configured mode with unreachable provider falls back to the deterministic engine with a caveat; key never leaks | **9 checks passed, 0 failed** |

How the ten acceptance tests were exercised (all executed for real, not simulated):

1. **Hotel isolation** — Marina's procurement proposal returns 404 for Al Noor and cannot be
   approved/rejected by Al Noor; Al Noor cannot save Marina's recipe into a plan; forged
   `?hotelId=`/`?hotel=` parameters leave forecasts and dashboards unchanged; each hotel's HTML
   shows only its own name; DB shows hashed passwords (128-hex scrypt + 32-hex salt), SHA-256
   session hashes, per-hotel row counts and no cross-hotel recipe items.
2. **Demand prediction** — Al Noor Sat 5 Dec breakfast: 271 guests, 747 forecast portions, 795
   recommended (`ceil5(747 × 1.06)`), 48 expected surplus, weekday factor 1.01, confidence 95,
   every dish obeys the same formula; `guests=400` and `buffer=0.12` overrides hold; invalid
   meal/buffer/date return 400.
3. **Waste calculation** — recording 120 produced / 96 consumed / 12 discarded for pancakes
   returns surplus 24, surplus 20%, waste 10%, costs 76.08 / 38.04 (× 3.17 per portion), persists
   one manual `production` row and updates on re-record; consumed > produced, discarded > surplus,
   zero, negative, non-numeric, wrong-meal and cross-hotel recipes are rejected with 400.
4. **Inventory accounting** — 60 ingredients analysed; items with sufficient usable stock are
   never purchased; shortages net usable stock; expiry within 3 days flagged; on a DB copy, an
   expired item shows `usableStockQty: 0`, `status: "expired"` and triggers a full replacement
   purchase.
5. **Budget optimization** — Desert Bloom 80 guests at AED 900: 908.00 → 785.80 (saves 122.20,
   meets budget); Al Noor 180 guests at AED 1,800: 2,157.65 → 1,744.20 (saves 413.45, meets);
   Al Noor at AED 250: 2,157.65 → 1,518.90, still 1,268.90 over, floors untouched; generous budget
   returns "already within" with no changes and no proposal; every cost equals Σ portions × cost
   per portion and savings/overage flags are consistent in all 216 grid cases.
6. **Agent invokes the right tool** — the seven example questions plus a meal-cost and a
   recommendations question route to `forecast_meal_demand`, `calculate_food_surplus`,
   `analyze_inventory`, `get_hotel_overview`, `calculate_meal_cost`, `generate_recommendations`,
   `get_historical_performance`; the optimize question calls `optimize_menu_budget`, drafts one
   pending proposal (deduplicated on repeat), leaves the saved plan unchanged and quotes the
   optimizer's exact figures (2,157.65 / 1,744.20 / 413.45).
7. **Ambiguity** — "How much food should we prepare?", "Optimize the menu for guests",
   "Optimize dinner for 120 guests" (no budget) and an unrelated question return clarifying
   questions with zero tool calls; blank or >1,000-character questions return 400.
8. **Approval gating** — drafting does not change the plan; editing a portion below its floor is
   rejected for pancakes (120 → 50 "cannot go below the service floor of 90 portions" in that
   run); a valid edit recalculates cost and stays pending; approval applies exactly the proposed
   portions, updates the plan's guest count, records decider/note/time, and is then immutable;
   cross-tenant approval is rejected; rejection is recorded and blocks later approval; a
   production adjustment only applies after approval.
9. **Persistence** — after killing and restarting the dev server, the same session cookie still
   works, the approved plan portions and decision record are read from the restarted process and
   physically present in `data/foodwise.db`, and the assistant answers from the persisted data.
10. **Error handling** — ten invalid plan payloads, five invalid proposal calls, four invalid
    settings payloads, invalid optimizer inputs, unknown export type, bad forecast inputs, bad
    waste inputs, logout invalidation and malformed JSON all return clean 400/401 responses (no
    500s); CSV exports work for all six report types; settings save and are reflected across the
    workspace, then restored.

Additionally, the UI was driven in a real browser (in-app Chromium): sign-in, all eight pages at
1440×900 with no horizontal overflow, five rendered charts (3 on Overview, 1 on Waste, 1 on
Reports), the assistant sample-question flow (answer + tool trace + fallback badge), and the
optimizer flow (run with 180 guests / AED 1,200 → "Still above budget, saves 272.85, floors kept"
→ Send to approval → Approve & apply → card marked Approved, pending count 2 → 1). Visual
screenshots were not captured because the browser panel was not visible in this session.

---

## Known limitations

- **Serverless persistence**: on Vercel (read-only filesystem) each serverless instance keeps its
  own SQLite file. With a private Vercel Blob store linked (`BLOB_READ_WRITE_TOKEN` present) the
  database is synced through a shared snapshot (`src/lib/state-sync.ts`): pulled per request and
  pushed after every mutating API response, so logins, registrations, approvals and settings are
  shared across instances and survive cold starts. Remaining caveat: two writes made at the same
  instant on different instances race and the last write wins, and the snapshot is whole-database
  (no row-level merge) — fine for a demo, not for concurrent multi-user production traffic. If no
  Blob token is configured the app falls back to the per-instance temp file, where only the seeded
  demo hotels (present in every instance) and the signed session cookie work across instances. Run
  on a host with a persistent disk (Docker/VM/Fly with a volume) or swap in a hosted database for
  real production persistence. The Settings page and `/api/health` report the active mode. Set
  `FW_SESSION_SECRET` to a private random value for any public deployment.
- **Demo clock**: `DEMO_TODAY` is fixed at 2026-12-04 so seeded services, forecasts and plans line
  up deterministically; it is not tied to the real date.
- **Currency**: AED only; other currency symbols in questions are treated as AED and disclosed.
- **Deterministic agent**: without an API key the assistant is a rule-based planner over the eight
  tools (great for demos and verifiable), not free-form reasoning; live model quality depends on
  the configured provider.
- **Live AI path** was verified against a configured-but-unreachable endpoint (fallback), not
  against a real provider key.
- **Forecast model**: recency-weighted historical averages with weekday blending — no seasonality,
  holidays or event calendar; dishes without history are excluded rather than guessed.
- **Optimizer**: single-service scope, heuristics (right-size, same-course substitution, optional
  trimming) rather than a global MILP; it only reduces/swaps within the existing menu and never
  adds new recipes.
- **Sequential ids/seeding** are deterministic per hotel; resetting demo data signs everyone out
  and removes all registered workspaces along with their data.
- **New workspaces start from zero history**: forecasting stays in "not enough history" until at
  least two closed services per meal are recorded in Waste Intelligence; waste trends and meal
  performance fill in from recorded actuals. Nothing is fabricated for a registered hotel.
- **Registered workspace on serverless hosting**: with the Blob snapshot sync active (as in the
  live Vercel deployment), a registered workspace is pushed to the shared snapshot on registration
  and every setup step, so the wizard continues on whichever instance handles the next request.
  Without a Blob store (plain serverless, per-instance temp file), the instance that handled
  `/api/register` holds the new hotel and user only in its own SQLite file and a later request
  routed to another instance treats the session as signed out — local runs and Docker/VM
  deployments with a persistent disk are unaffected and keep registered workspaces fully working.
- No supplier delivery, invoicing or payment integration — procurement is a recorded purchase list
  only, by design.

---

## Run locally

Requirements: Node.js ≥ 22.5 (uses the built-in `node:sqlite`; tested on Node 24.22 on Apple
Silicon). No environment variables are needed for the full demo.

```bash
npm install
npm run dev            # http://localhost:3000
```

Production build:

```bash
npm run build
npm run start          # serves the production build on PORT (default 3000)
```

The database file is created and seeded automatically on first request at `data/foodwise.db`.
Delete it (or use Settings → Reset demo data) to start from fresh sample data.

Optional AI configuration (server-side environment variables only):

```bash
AI_API_KEY=...              # or OPENAI_API_KEY
AI_BASE_URL=https://api.openai.com/v1   # any OpenAI-compatible endpoint
AI_MODEL=gpt-4o-mini
```

Without a key the assistant runs the deterministic tool engine and labels every answer as such.

### Re-running the acceptance suite

```bash
PORT=3100 npm run dev &
# reset demo data, then run the main phase (tests 1–8, 10 + UI)
node scripts/acceptance.mjs main
# restart the dev server, then run the persistence phase (test 9)
node scripts/acceptance.mjs persist
# self-service registration + guided setup suite (cleans up after itself)
node scripts/onboarding-check.mjs
# engine-level checks (works on a copy, safe to run any time)
npx -y tsx@4 scripts/engine-checks.mts
# optional: live-AI fallback (dead endpoint)
npm run build && AI_API_KEY=sk-test-invalid npx next start -p 3101 &
BASE=http://localhost:3101 node scripts/ai-fallback-check.mjs
```

`scripts/acceptance.mjs` defaults to `BASE=http://localhost:3100` and expects freshly reset demo
data; `persist` reuses the session cookie saved by `main` in `/tmp/fw_state.json`.
`scripts/onboarding-check.mjs` registers a throwaway hotel, walks every setup action and page, and
deletes the rows it created at the end.

---

## Deployment

### Vercel (current live demo)

The app deploys as-is (no configuration needed) with the CLI:

```bash
npx -y vercel@64.7.0 deploy --yes           # preview/aligned deployment
npx -y vercel@64.7.0 deploy --temporary --yes   # anonymous temporary deployment
```

On Vercel the filesystem is read-only, so `getDb()` falls back to `os.tmpdir()`. The live project
has a private Vercel Blob store linked (`npx -y vercel@64.7.0 blob create-store foodwise-state
--access private --yes`, which also writes `BLOB_READ_WRITE_TOKEN` into `.env.local` — gitignored);
with that token present, `/api/health` reports `storage: "blob-snapshot"` and `persistent: true`
and the shared snapshot lives at `state/foodwise.db` inside the store. Without the token the app
falls back to the per-instance temp file (`storage: "temp-file"`, `persistent: false`), where only
the seeded demo hotels work across instances. To exercise blob mode locally, run
`FW_STATE_BLOB=1 FW_STATE_BLOB_PATH=state/test.db npm run dev` (the path override keeps test runs
away from the live snapshot; delete the test blob afterwards). For heavier production use choose
one of:

- **Docker on a VM / Fly.io / Render with a volume** — the included `Dockerfile` builds and runs
  the app; mount a volume at `/app/data` (see `fly.toml`) so `data/foodwise.db` survives restarts.
- **Vercel + hosted database** — replace the storage module in `src/lib/db.ts` with a hosted SQLite
  (e.g. Turso) or Postgres client; engines only need a synchronous `prepare/all/get/run`-style
  facade.
- Set AI environment variables in the host's dashboard (never in the repo).

### Docker

```bash
docker build -t foodwise-ai .
docker run -p 3000:3000 -v foodwise_data:/app/data foodwise-ai
```

`/api/health` returns `persistent: true, storage: "local-file"` when `/app/data` is writable.

---

## Suggested demo scenario (about 5 minutes)

1. **Sign in as Al Noor Grand Hotel** (`manager@alnoor.foodwise.demo` / `alnoor-demo`). The
   Overview shows today's picture on clean demo data: **754** guests expected across three
   services (Breakfast 290 · Lunch 191 · Dinner 273), **2,610** planned portions (AED 11,701
   planned) against a daily budget of AED 11,050 — **5.9% over budget** — forecast production
   2,225, expected surplus 130 (5.9%), estimated waste cost AED 238, weekly consumption and
   waste trend charts, budget-vs-expenditure bars and rule-based recommendations.
2. **Forecasting** → Sat 5 Dec, Breakfast: 271 expected guests, 747 forecast portions, **795**
   recommended (747 × 1.06, rounded up to 5s), expected surplus 48, confidence 95. Expand "How
   this number was built" to show recency weights, the 1.01 Saturday factor and the historical
   comparison.
3. **Waste Intelligence** → 7 days (last closed: Fri 27 Nov → Thu 3 Dec): 16,115 produced,
   3,369 surplus (20.9%), 2,675 discarded (16.6% waste rate), usable surplus 694 portions worth
   AED 3,160, wasted-food cost AED 10,925.54, food efficiency 79.1%. Breakfast is the worst
   service (27.9% surplus, 23.6% waste rate); Pancakes with maple syrup (29.5% waste rate) and
   Farmhouse scrambled eggs (26.9%) lead the dish table. Show usable surplus vs discarded and
   record a manual service line if you like.
4. **Inventory** → 4 shortfalls across 2 suppliers totalling AED 1,890.33 (Eggs and Chicken
   breast from Al Safa Dairy; Bananas and Garlic from Emirates Farm Direct), expiring alerts
   (Strawberries in 1 day, Milk in 2 days — both covered by existing stock so no purchase is
   recommended), the 60-ingredient register with "excluded: expired" logic and the
   supplier-grouped procurement plan; create a procurement list proposal and reject it to show
   the decision record.
5. **Meal Planning** → 5 Dec, Breakfast, run the **budget optimizer** for **180 guests, AED 1,800**
   budget: 2,157.65 → **1,744.20** (saves 413.45, meets budget) with six portion adjustments and
   their reasons; then try **AED 250** to show it refuses to cut below service floors (1,518.90,
   still 1,268.90 over). Use "Send to approval", edit a portion, then Approve & apply — the saved
   plan updates and the proposal is locked in history.
6. **AI Assistant** → ask "Why did we waste so much food yesterday?" then "What ingredients will
   expire soon?" and "Can you optimize tomorrow's breakfast for 180 guests with a AED 1,800
   budget?" — show the tool trace, the fallback badge and the drafted proposal. Ask an ambiguous
   question to show it asks for clarification.
7. **Reports** → efficiency trend, weekly waste, monthly expenditure, proposal history and CSV
   export. **Settings** → change the safety buffer or budgets, show storage/AI mode, then "Switch
   property" to **Desert Bloom Retreat** (`manager@desert.foodwise.demo` / `desert-demo`) and run
   the optimizer for 80 guests at AED 900 (908.00 → 785.80) to show the tenant switch and its
   tighter-budget menu.
