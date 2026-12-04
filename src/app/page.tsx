import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Camera,
  ClipboardCheck,
  Repeat2,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  Wheat,
} from "lucide-react";
import { Badge, ButtonLink, DemoNote, buttonClass } from "@/components/ui";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-ivory">
      <header className="sticky top-0 z-30 border-b border-line bg-ivory/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl bg-forest-900 text-[11px] font-semibold text-ivory">
              FW
            </span>
            <span className="text-sm font-semibold tracking-[-0.01em] text-ink">FoodWise</span>
            <span className="hidden text-[10px] uppercase tracking-[0.14em] text-muted sm:inline">
              Dubai AI Agent Competition
            </span>
          </Link>
          <nav className="hidden items-center gap-5 text-[12px] text-ink-soft md:flex">
            <a href="#how" className="hover:text-forest-700">
              How it works
            </a>
            <a href="#edge" className="hover:text-forest-700">
              Why it is different
            </a>
            <a href="#trust" className="hover:text-forest-700">
              Responsible AI
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/partner" className={buttonClass("ghost", "sm")}>
              Partner portal
            </Link>
            <ButtonLink href="/app" size="sm">
              Launch demo
            </ButtonLink>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:pb-24 lg:pt-20">
          <div>
            <Badge tone="amber">Working prototype · demo environment</Badge>
            <h1 className="mt-5 font-display text-[44px] font-medium leading-[1.02] tracking-[-0.03em] text-ink sm:text-6xl">
              Prepare smarter.
              <br />
              Waste less.
            </h1>
            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-ink-soft">
              FoodWise is an AI agent for hotel kitchens. It predicts dinner demand, recommends what to
              prepare, helps staff record real surplus, and coordinates redistribution to community
              partners — with a human approving every consequential step.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <ButtonLink href="/app">
                Launch the hotel demo <ArrowRight size={15} />
              </ButtonLink>
              <ButtonLink href="/partner" variant="secondary">
                <Truck size={15} /> See the partner side
              </ButtonLink>
            </div>
            <p className="mt-6 max-w-lg text-[11px] leading-relaxed text-muted">
              Marina View Hotel and every redistribution partner shown in this prototype are fictional.
              Dates, guests and food data are a constructed demo scenario, clearly labeled throughout.
            </p>
          </div>

          <div className="relative">
            <div className="rounded-2xl border border-line bg-paper p-5 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                  Today&rsquo;s briefing · demo
                </p>
                <Badge tone="forest">Friday dinner</Badge>
              </div>
              <p className="mt-3 font-display text-2xl font-medium tracking-[-0.01em] text-ink">
                220 guests expected
              </p>
              <p className="mt-1 text-[12px] text-muted">
                Predicted from the last 10 comparable Friday services.
              </p>
              <div className="mt-4 space-y-2">
                {[
                  ["Saffron rice", "300 → 120 portions", "Third Friday in a row with surplus"],
                  ["Roasted vegetables", "130 → 105 portions", "Recurring Thursday surplus pattern"],
                  ["Grilled chicken", "130 → 125 portions", "High confidence, tight band"],
                ].map(([dish, plan, note]) => (
                  <div key={dish} className="rounded-xl border border-line bg-ivory/60 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12px] font-medium text-ink">{dish}</p>
                      <p className="font-mono text-[11px] text-forest-700">{plan}</p>
                    </div>
                    <p className="mt-0.5 text-[10px] text-muted">{note}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 space-y-2 border-t border-line pt-4">
                <div className="flex items-center justify-between rounded-xl border border-[#e8cf9a] bg-amber-soft px-3 py-2">
                  <p className="text-[11px] text-[#7a5a1c]">Awaiting safety sign-off · 1 entry</p>
                  <ShieldCheck size={14} className="text-[#7a5a1c]" />
                </div>
                <div className="flex items-center justify-between rounded-xl border border-line bg-ivory/60 px-3 py-2">
                  <p className="text-[11px] text-ink-soft">Redistribution · manager approval required</p>
                  <ClipboardCheck size={13} className="text-forest-700" />
                </div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-4 hidden rounded-xl border border-line bg-ivory px-3 py-2 text-[10px] text-muted shadow-card sm:block">
              Numbers are computed by deterministic formulas — no invented output.
            </div>
          </div>
        </section>

        <section className="border-y border-line bg-paper">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-3 sm:px-6">
            <div>
              <Wheat size={18} className="text-forest-700" />
              <h2 className="mt-3 text-sm font-semibold text-ink">Waste starts before cooking</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                Kitchens often cook to habit, not to tonight&rsquo;s bookings and history. The cheapest
                surplus is the surplus you never prepare.
              </p>
            </div>
            <div>
              <Camera size={18} className="text-forest-700" />
              <h2 className="mt-3 text-sm font-semibold text-ink">Surplus is recorded too late</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                By the time anyone weighs what is left, the collection window is gone. Recording has to be
                quick or it does not happen.
              </p>
            </div>
            <div>
              <Repeat2 size={18} className="text-forest-700" />
              <h2 className="mt-3 text-sm font-semibold text-ink">Coordination is fragmented</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                Safety checks, manager approval and partner acceptance often live in chats, calls and
                memory. Nothing is traceable afterwards.
              </p>
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">One connected loop</p>
            <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.02em] text-ink sm:text-4xl">
              An agent, not a dashboard bolt-on
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              FoodWise is not an image classifier with a chat window. It connects forecasting, kitchen
              decisions, surplus capture, safety verification, human approvals and partner coordination —
              and it remembers what happened.
            </p>
          </div>

          <ol className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Users,
                title: "1 · Predict demand",
                body: "Reads bookings and the last 10 comparable services. Weighted by weekday and recency, with a 6% buffer.",
              },
              {
                icon: Sparkles,
                title: "2 · Recommend preparation",
                body: "Suggests portions per dish against habit, with ingredient needs, estimated cost and reasoning.",
              },
              {
                icon: ClipboardCheck,
                title: "3 · Human approval",
                body: "The kitchen manager approves, adjusts or dismisses every recommendation. Nothing is automatic.",
              },
              {
                icon: Camera,
                title: "4 · Record real surplus",
                body: "Staff upload a photo for a dish suggestion, then enter the measured weight. AI never estimates quantities.",
              },
              {
                icon: ShieldCheck,
                title: "5 · Verify, then coordinate",
                body: "A qualified person signs the safety checklist before any request reaches a redistribution partner.",
              },
              {
                icon: Truck,
                title: "6 · Close and learn",
                body: "Partner acceptance, collection and completion are logged. The outcome feeds the next prediction.",
              },
            ].map((step) => (
              <li key={step.title} className="rounded-2xl border border-line bg-paper p-5">
                <step.icon size={17} className="text-forest-700" />
                <h3 className="mt-3 text-[13px] font-semibold text-ink">{step.title}</h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="edge" className="bg-forest-950 py-16 text-ivory lg:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ivory/50">
                Three headline capabilities
              </p>
              <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.02em] sm:text-4xl">
                What makes FoodWise different
              </h2>
            </div>
            <div className="mt-10 grid gap-4 lg:grid-cols-3">
              {[
                {
                  tag: "Prevent waste before it happens",
                  title: "What-If Kitchen Simulator",
                  body: "Move tonight's attendance from 220 to 280 and watch recommended portions, ingredient requirements and estimated cost recompute live — with the reasoning behind each change.",
                  href: "/app/predict#simulator",
                  link: "Try the simulator",
                },
                {
                  tag: "Learn across services",
                  title: "Waste Memory",
                  body: "FoodWise detects recurring surplus from stored history: \u201cthis is the third Friday this month that saffron rice produced excess portions\u201d — with the evidence rows behind it.",
                  href: "/app/memory",
                  link: "See the memory",
                },
                {
                  tag: "Coordinate an actual process",
                  title: "Two-sided workflow",
                  body: "A hotel dashboard and a partner portal share one dataset. Approve a request on the hotel side and watch it appear, get accepted and close on the partner side.",
                  href: "/partner",
                  link: "Open the partner side",
                },
              ].map((item) => (
                <article key={item.title} className="flex flex-col rounded-2xl border border-ivory/12 bg-ivory/[0.04] p-5">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-ivory/45">{item.tag}</p>
                  <h3 className="mt-2 font-display text-xl font-medium">{item.title}</h3>
                  <p className="mt-2 flex-1 text-[12px] leading-relaxed text-ivory/65">{item.body}</p>
                  <Link
                    href={item.href}
                    className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-medium text-ivory/85 hover:text-ivory"
                  >
                    {item.link} <ArrowRight size={13} />
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Live demo path</p>
              <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.02em] text-ink">
                One workflow, end to end
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                The prototype follows a single Friday dinner at a fictional Dubai hotel. Every action below is
                real within the demo — it writes to the same local dataset both sides read.
              </p>
              <div className="mt-5 rounded-2xl border border-line bg-paper p-4">
                <p className="text-[11px] leading-relaxed text-muted">
                  <span className="font-semibold text-ink-soft">Reset anytime.</span> The dashboard has a reset
                  control that restores the demo scenario so the story can be run again in front of judges.
                </p>
              </div>
            </div>
            <ol className="space-y-2.5">
              {[
                "FoodWise predicts 220 guests and flags overproduction risk in saffron rice.",
                "The manager reviews and approves the preparation plan dish by dish.",
                "After service, staff upload a photo and enter the measured surplus weight.",
                "The agent evaluates eligibility — and blocks coordination until safety is verified.",
                "A qualified person completes the safety checklist; the manager approves the request.",
                "The demo partner accepts, collects and completes it. Analytics update from the recorded outcome.",
              ].map((line, index) => (
                <li key={line} className="flex gap-3 rounded-xl border border-line bg-paper px-4 py-3">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-forest-800 font-mono text-[10px] text-ivory">
                    {index + 1}
                  </span>
                  <p className="text-[12px] leading-relaxed text-ink-soft">{line}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="trust" className="border-y border-line bg-sage-50">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                  Responsible AI by design
                </p>
                <h2 className="mt-2 font-display text-2xl font-medium tracking-[-0.015em] text-ink">
                  The agent proposes. People decide.
                </h2>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2">
                {[
                  ["AI never certifies food safety", "A qualified human signs the checklist. AI cannot approve donation because a photo looks fine."],
                  ["Every consequential action is gated", "Preparation plans, redistribution requests and completion states all require explicit human approval."],
                  ["Numbers come from rules, not the model", "Quantities, weights, money and statuses are deterministic. AI reasoning is presented separately."],
                  ["Honest demo boundaries", "Fictional partners, no real organisations contacted, simulated vision and reasoning clearly labeled."],
                ].map(([title, body]) => (
                  <li key={title} className="rounded-xl border border-line bg-paper p-4">
                    <div className="flex items-center gap-2">
                      <ShieldCheck size={14} className="text-forest-700" />
                      <p className="text-[12px] font-semibold text-ink">{title}</p>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
              Business model · hypothesis
            </p>
            <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.02em] text-ink">
              A clear path after the prototype
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              These are stated as hypotheses, not validated figures. The prototype exists to prove the
              workflow and the agent behaviour first.
            </p>
          </div>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {[
              ["Hotel subscription", "A per-kitchen SaaS tier for forecasting, surplus capture and impact reporting, priced against documented food cost saved."],
              ["Partner network", "Free or subsidised access for community organisations — their participation is what makes redistribution possible."],
              ["Impact reporting", "Exportable waste-prevention reporting for sustainability and ESG teams. Value grows with consistent recording."],
            ].map(([title, body]) => (
              <div key={title} className="rounded-2xl border border-line bg-paper p-5">
                <Building2 size={16} className="text-forest-700" />
                <h3 className="mt-3 text-[13px] font-semibold text-ink">{title}</h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-forest-900 px-6 py-8 text-ivory">
            <div>
              <h2 className="font-display text-2xl font-medium tracking-[-0.01em]">
                See the whole loop in about two minutes
              </h2>
              <p className="mt-1.5 text-[12px] text-ivory/60">
                No login, no API key, no external services. The demo runs on local data.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <ButtonLink href="/app" className="bg-ivory text-forest-900 hover:bg-white">
                Launch hotel demo <ArrowRight size={15} />
              </ButtonLink>
              <ButtonLink
                href="/partner"
                variant="secondary"
                className="border-ivory/25 bg-transparent text-ivory hover:border-ivory/50 hover:bg-ivory/10"
              >
                Partner portal
              </ButtonLink>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-paper">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[12px] font-semibold text-ink">FoodWise</p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted">
              Dubai AI Agent Competition · prototype
            </p>
          </div>
          <DemoNote>
            Fictional scenario for demonstration: Marina View Hotel, its staff and all redistribution
            partners are invented. FoodWise does not contact real organisations, does not certify food
            safety and does not present simulated outputs as measured results.
          </DemoNote>
        </div>
      </footer>
    </div>
  );
}
