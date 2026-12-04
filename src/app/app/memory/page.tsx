import Link from "next/link";
import { BrainCircuit, Sparkles } from "lucide-react";
import { readDB } from "@/lib/store";
import { detectWastePatterns, surplusLeaders } from "@/lib/memory";
import { tonightService } from "@/lib/plans";
import { fmtDate, fmtKg } from "@/lib/format";
import { Badge, ButtonLink, Card, Eyebrow, Meter } from "@/components/ui";
import { SurplusBars } from "@/components/charts";

export const dynamic = "force-dynamic";

function ordinal(n: number): string {
  const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${n}${suffix}`;
}

export default async function MemoryPage() {
  const db = await readDB();
  const service = tonightService(db);
  const patterns = detectWastePatterns(db, service.weekday);
  const leaders = surplusLeaders(db);
  const completed = db.services.filter((item) => item.status === "completed").length;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Waste memory</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink sm:text-[36px]">
            The agent remembers which dishes repeat
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            FoodWise compares every recorded service. Three or more consecutive similar services with
            surplus become a pattern — with dates, quantities and confidence attached. This is memory, not
            a one-time image guess.
          </p>
        </div>
        <Badge tone="forest">
          {patterns.length} repeating pattern{patterns.length === 1 ? "" : "s"} · {completed} services scanned
        </Badge>
      </section>

      {patterns.length === 0 ? (
        <Card className="p-6">
          <p className="text-sm text-muted">No repeating pattern yet — at least three similar services are required.</p>
        </Card>
      ) : (
        <div className="space-y-5">
          {patterns.map((pattern) => (
            <Card key={`${pattern.dishId}-${pattern.weekday}`} className="overflow-hidden">
              <div className="grid gap-0 lg:grid-cols-[1.35fr_1fr]">
                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={pattern.isTonight ? "amber" : "sage"}>
                      {ordinal(pattern.streak)} {pattern.weekday} in a row
                    </Badge>
                    {pattern.isTonight ? <Badge tone="forest">Due to repeat tonight</Badge> : null}
                  </div>
                  <h2 className="mt-2.5 font-display text-2xl font-medium tracking-[-0.01em] text-ink">
                    {pattern.dishName}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                    Surplus on the last {pattern.streak} {pattern.weekday} dinner services —{" "}
                    <span className="font-medium text-ink">{fmtKg(pattern.totalKg)}</span> recorded in total.
                    {pattern.isTonight
                      ? " Tonight is another Friday, with the same booking shape and menu."
                      : ` Watch the next ${pattern.weekday} service.`}
                  </p>

                  <div className="mt-3 flex items-center gap-2 text-[11px] text-muted">
                    <span className="w-20">Confidence</span>
                    <Meter value={pattern.confidence} className="max-w-[180px] flex-1" />
                    <span className="font-medium text-ink">{pattern.confidence}%</span>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <ButtonLink href={`/app/predict?dish=${pattern.dishId}#simulator`} size="sm">
                      Simulate a fix
                    </ButtonLink>
                    <ButtonLink href="/app/predict" variant="secondary" size="sm">
                      Review tonight&apos;s plan
                    </ButtonLink>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-muted">
                    Measured from recorded demo services. A pattern is a warning to review — not a
                    guarantee about tonight.
                  </p>
                </div>

                <div className="border-t border-line bg-ivory/50 p-5 sm:p-6 lg:border-l lg:border-t-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    Evidence
                  </p>
                  <div className="mt-2 overflow-hidden rounded-xl border border-line bg-paper">
                    <div className="grid grid-cols-[1.2fr_0.7fr_0.8fr_0.8fr_0.8fr] gap-1 border-b border-line px-3 py-2 text-[9px] uppercase tracking-[0.1em] text-muted">
                      <span>Date</span>
                      <span className="text-right">Guests</span>
                      <span className="text-right">Prepared</span>
                      <span className="text-right">Eaten</span>
                      <span className="text-right">Surplus</span>
                    </div>
                    {pattern.evidence.map((item) => (
                      <div
                        key={item.recordId}
                        className="grid grid-cols-[1.2fr_0.7fr_0.8fr_0.8fr_0.8fr] gap-1 border-b border-line/60 px-3 py-2 text-[11px] last:border-0"
                      >
                        <span className="text-ink-soft">{fmtDate(item.date)}</span>
                        <span className="text-right tabular-nums text-muted">{item.guests}</span>
                        <span className="text-right tabular-nums text-muted">{item.prepared}</span>
                        <span className="text-right tabular-nums text-muted">{item.consumed}</span>
                        <span className="text-right font-medium tabular-nums text-ink">
                          {item.excessKg.toFixed(1)} kg
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-[10px] leading-relaxed text-muted">
                    Quantities in portions; surplus measured in kg at the end of service.
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <Eyebrow>Recorded surplus</Eyebrow>
              <h2 className="mt-1 font-display text-xl font-medium text-ink">By dish, all time</h2>
            </div>
            <Badge tone="muted">Measured</Badge>
          </div>
          <div className="mt-3">
            <SurplusBars data={leaders.map((leader) => ({ name: leader.dishName, kg: leader.totalKg }))} />
          </div>
          <ul className="mt-2 space-y-1.5">
            {leaders.map((leader) => (
              <li key={leader.dishId} className="flex items-center justify-between text-[11px] text-muted">
                <span>{leader.dishName}</span>
                <span className="tabular-nums text-ink-soft">
                  {leader.totalKg.toFixed(1)} kg · {leader.services} service{leader.services === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5">
          <Eyebrow>How the memory works</Eyebrow>
          <h2 className="mt-1 font-display text-xl font-medium text-ink">
            Specific, dated, and explainable
          </h2>
          <ol className="mt-3 space-y-3">
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-forest-800 text-[10px] font-semibold text-ivory">
                1
              </span>
              <p className="text-xs leading-relaxed text-ink-soft">
                Each completed service stores prepared, consumed and measured surplus per dish.
              </p>
            </li>
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-forest-800 text-[10px] font-semibold text-ivory">
                2
              </span>
              <p className="text-xs leading-relaxed text-ink-soft">
                The agent groups records by dish and weekday, then counts consecutive seven-day gaps.
              </p>
            </li>
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-forest-800 text-[10px] font-semibold text-ivory">
                3
              </span>
              <p className="text-xs leading-relaxed text-ink-soft">
                Three or more consecutive services becomes a pattern. It feeds the briefing and the
                preparation recommendation — still approved by a person.
              </p>
            </li>
          </ol>
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-ivory/60 p-3">
            <BrainCircuit size={15} className="mt-0.5 shrink-0 text-forest-700" />
            <p className="text-[11px] leading-relaxed text-muted">
              Because the memory is stored, the agent can say <em>&ldquo;the third Friday in a row&rdquo;</em>{" "}
              with dates and kilograms — not just &ldquo;this looks like waste.&rdquo;
            </p>
          </div>
          <Link
            href="/app/analytics"
            className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-forest-700 hover:underline"
          >
            See the measurable impact <Sparkles size={11} />
          </Link>
        </Card>
      </div>
    </div>
  );
}
