# FoodWise

**Prepare smarter. Waste less.**

FoodWise is an AI food-surplus agent for hotel kitchens, built as a working prototype for the
Dubai AI Agent Competition (طَبّق في دبي). It connects demand prediction, preparation planning,
surplus capture, human safety verification and redistribution coordination into one traceable
workflow — with a human approving every consequential action.

The demo follows one Friday dinner at **Marina View Hotel**, a fictional Dubai property. Every
business, partner and person in the app is invented and clearly labeled as demo data.

---

## Three headline capabilities

1. **What-If Kitchen Simulator** (`/app/predict#simulator`) — move tonight's attendance from 220 to
   280 and watch recommended portions, ingredient requirements and estimated cost recompute live,
   with per-dish reasoning and a baseline comparison.
2. **Waste Memory** (`/app/memory`) — recurring surplus is detected from stored service history, not
   a single photo. Example: "This is the third Friday this month that saffron rice produced excess
   portions," with the evidence rows behind each pattern.
3. **Two-sided workflow** (`/app` ↔ `/partner`) — the hotel dashboard and the partner portal share
   one dataset. Approve a request on the hotel side, then accept, collect and complete it on the
   partner side.

Plus: a deterministic agent console (`/app`), safety-gated surplus intake (`/app/surplus`), and a
transparent impact report (`/app/analytics`).

---

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Requirements: Node.js 20+ (developed on Node 24). No API keys, accounts, database or external
services are required. All data is local.

Useful routes:

| Route | Purpose |
| --- | --- |
| `/` | Landing page |
| `/app` | Hotel dashboard (overview, briefing, agent console) |
| `/app/predict` | Predictions, plan approval, What-If simulator |
| `/app/memory` | Recurring waste patterns with evidence |
| `/app/surplus` | Surplus intake, safety verification, request creation |
| `/app/redistribution` | Manager-side coordination queue |
| `/app/analytics` | Impact score, charts, transparency legend |
| `/partner` | Separate redistribution-partner portal (same data) |

The **Reset demo** control in the dashboard sidebar restores the seed scenario. You can also call
`POST /api/reset` directly. Delete `data/db.json` to regenerate it on the next request.

### Demo script (about 2 minutes)

1. `/app` — read the daily briefing: 220 guests, overproduction risk in saffron rice, and the
   "third Friday in a row" memory signal.
2. `/app/predict` — approve the plan; then drag the simulator from 220 to 280 guests.
3. `/app/surplus` — record surplus (photo step is optional), confirm the measured weight.
4. Try to prepare a request before safety verification — FoodWise blocks it.
5. Complete the safety checklist as a qualified person, then prepare the request.
6. `/app/redistribution` — approve the request as the manager.
7. `/partner` — accept, confirm collection, mark completed.
8. `/app/analytics` — the recorded outcome updates the impact figures.

---

## What is real, estimated and simulated

The prototype never presents simulated output as measured fact.

- **Measured** — weights, consumed portions and safety checklist entries entered by staff.
- **Estimated** — forecasts, avoided cost, ingredient needs and the impact score. These come from
  deterministic formulas over the stored history, not from a language model.
- **Simulated** — the photo "vision" step (a stable hash suggests a dish at 76–92% confidence; it
  never estimates weight) and the agent's reasoning/tool trace. Both are labeled in the UI.
- **Fictional** — all businesses, partners, staff and the scenario itself. No real organisation is
  contacted, and the app does not use logos or claims from real entities.

Responsible-AI rules enforced by the implementation:

- AI never certifies food safety; a named human signs a four-point checklist first.
- Redistribution requests cannot be created until safety is verified.
- Preparation plans and requests require explicit manager approval.
- Status changes follow a fixed state machine with event history.
- Quantities, money and statuses are computed deterministically; reasoning text is separate.

---

## Stack

- Next.js 16 (App Router, TypeScript, `src/` directory) + React 19
- Tailwind CSS v4 with design tokens in `src/app/globals.css`
- Recharts for charts, lucide-react for icons
- File-based JSON store at `data/db.json` with atomic writes and a serialized write queue
  (`src/lib/store.ts`)

Key modules:

- `src/lib/forecast.ts` — weighted comparable-service forecasting (weekday ×2, recency decay, 6%
  buffer, rounded to 5 portions)
- `src/lib/memory.ts` — consecutive-week surplus pattern detection
- `src/lib/impact.ts` — deterministic impact score and weekly aggregates
- `src/lib/agent.ts` — deterministic intent routing with simulated tool trace
- `src/app/api/*` — reset, plans, surplus, verification, requests and agent endpoints

---

## Deployment notes

The prototype is a single deployable Next.js app, but the JSON store writes to the local filesystem.
Choose a host with a persistent disk:

- **Render / Railway / Fly.io** with a mounted volume at `data/` — works as-is and persists across
  restarts.
- **Vercel** — builds and runs as-is. Because the filesystem is read-only, `src/lib/store.ts` falls
  back to an in-memory store per serverless instance, so the demo works but data is not shared or
  persistent between instances. Do not present it as durable.
- For production, replace `src/lib/store.ts` with a real database (e.g., Postgres) — the rest of the
  app only depends on its `readDB` / `mutateDB` interface.

```bash
npm run build
npm start
```

---

## Verification status

Verified in this build:

- `npm run build` passes (TypeScript + production build).
- All pages return 200; rendering and navigation checked in the in-app browser with no console
  errors.
- Full workflow exercised over HTTP against the dev server: plan approval → surplus record →
  request blocked before safety verification → checklist verification → request creation →
  manager approval → partner accept → collect → complete, with the record visible on both sides.
- Simulated photo analysis, the agent endpoint and the reset endpoint were exercised directly.

Not verified: pointer-level browser interaction (clicks, slider drag) in a visible Browser surface —
the automation surface was hidden during testing. The corresponding client components are
type-checked and their server calls were tested, but run the demo script once by hand before
presenting.
