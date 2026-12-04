import Link from "next/link";
import { Check, Circle } from "lucide-react";
import type { DB } from "@/lib/types";
import { cx } from "@/components/ui";

export function DemoPath({ db }: { db: DB }) {
  const since = db.meta.sessionStartedAt;

  const steps = [
    {
      title: "Approve a prep change",
      hint: "Tonight's plan",
      href: "/app/predict",
      done: db.decisions.some((decision) => decision.at > since && decision.action === "approved"),
    },
    {
      title: "Record surplus",
      hint: "Photo + measured weight",
      href: "/app/surplus",
      done: db.surplusRecords.some((record) => record.createdAt > since),
    },
    {
      title: "Human safety sign-off",
      hint: "AI never certifies safety",
      href: "/app/surplus",
      done: db.surplusRecords.some(
        (record) => record.safety.verifiedAt && record.safety.verifiedAt > since,
      ),
    },
    {
      title: "Prepare a request",
      hint: "Verified surplus only",
      href: "/app/redistribution",
      done: db.requests.some((request) => request.createdAt > since),
    },
    {
      title: "Partner confirms",
      hint: "Partner portal",
      href: "/partner",
      done: db.requests.some((request) =>
        request.events.some(
          (event) => event.actor === "partner" && event.at > since && /accept/i.test(event.text),
        ),
      ),
    },
    {
      title: "Collection completed",
      hint: "Closes the learning loop",
      href: "/app/analytics",
      done: db.requests.some(
        (request) => request.status === "completed" && request.updatedAt > since,
      ),
    },
  ];

  const completed = steps.filter((step) => step.done).length;
  const nextIndex = steps.findIndex((step) => !step.done);

  return (
    <section className="rounded-2xl border border-line bg-paper p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
            Live demo path
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            Follow the five-minute story end to end. {completed} of {steps.length} completed this
            session.
          </p>
        </div>
        <Link href="/partner" className="text-[11px] font-medium text-forest-700 hover:underline">
          Open partner portal →
        </Link>
      </div>
      <ol className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {steps.map((step, index) => (
          <li key={step.title}>
            <Link
              href={step.href}
              className={cx(
                "flex h-full items-start gap-2 rounded-xl border px-3 py-2.5 transition",
                step.done
                  ? "border-forest-700/20 bg-sage-50"
                  : index === nextIndex
                    ? "border-forest-700/30 bg-paper ring-1 ring-forest-700/20 hover:bg-sage-50"
                    : "border-line bg-ivory/50 hover:bg-sage-50",
              )}
            >
              <span
                className={cx(
                  "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold",
                  step.done
                    ? "border-forest-700 bg-forest-700 text-ivory"
                    : "border-line-strong bg-paper text-muted",
                )}
              >
                {step.done ? <Check size={11} /> : <Circle size={7} className="fill-current opacity-40" />}
              </span>
              <span>
                <span className={cx("block text-xs font-medium leading-snug", step.done ? "text-forest-800" : "text-ink")}>
                  {step.title}
                </span>
                <span className="mt-0.5 block text-[10px] leading-snug text-muted">{step.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[10px] text-muted">
        Tracks this demo session only. Reset demo data restores the seeded state.
      </p>
    </section>
  );
}
