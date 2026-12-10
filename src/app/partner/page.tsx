import type { Metadata } from "next";
import Link from "next/link";
import { readDB } from "@/lib/store";
import { fmtLongDate } from "@/lib/format";
import { todayISO } from "@/lib/clock";
import { Badge, Card, Eyebrow, Stat, buttonClass, cx } from "@/components/ui";
import { RequestCard } from "@/components/request-card";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Partner portal — FoodWise" };

export default async function PartnerPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ partner?: string }>;
}) {
  const db = await readDB();
  const { partner: requestedPartner } = await searchParams;
  const activePartner =
    db.partners.find((partner) => partner.id === requestedPartner) ?? db.partners[0];
  const recordById = new Map(db.surplusRecords.map((record) => [record.id, record]));

  const mine = db.requests.filter(
    (request) => request.partnerId === activePartner.id && request.status !== "awaiting_approval",
  );
  const incoming = mine.filter((request) => request.status === "awaiting_partner");
  const activeCollections = mine.filter((request) =>
    ["collection_scheduled", "collected"].includes(request.status),
  );
  const history = mine.filter((request) => ["completed", "declined", "cancelled"].includes(request.status));
  const completedKg = history
    .filter((request) => request.status === "completed")
    .reduce((sum, request) => sum + request.qtyKg, 0);

  return (
    <div className="min-h-screen bg-ivory">
      <header className="bg-forest-950 text-ivory">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-8 place-items-center rounded-xl bg-ivory/10 text-sm font-semibold">
              FW
            </span>
            <div>
              <p className="text-[13px] font-semibold tracking-[0.01em]">FoodWise Partner Portal</p>
              <p className="text-[10px] uppercase tracking-[0.16em] text-ivory/50">
                Redistribution side · demo environment
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <nav className="hidden items-center gap-1 text-[11px] text-ivory/60 sm:flex">
              <a href="#incoming" className="rounded-full px-3 py-1 hover:bg-ivory/10 hover:text-ivory">
                Incoming
              </a>
              <a href="#active" className="rounded-full px-3 py-1 hover:bg-ivory/10 hover:text-ivory">
                Active
              </a>
              <a href="#history" className="rounded-full px-3 py-1 hover:bg-ivory/10 hover:text-ivory">
                History
              </a>
            </nav>
            <Link
              href="/app"
              className="rounded-full border border-ivory/20 px-3 py-1.5 text-[11px] text-ivory/80 hover:bg-ivory/10 hover:text-ivory"
            >
              Hotel dashboard →
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <section className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Eyebrow>Acting as a demo partner · {fmtLongDate(todayISO())}</Eyebrow>
            <h1 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink">
              {activePartner.name}
            </h1>
            <p className="mt-1 text-sm text-ink-soft">
              {activePartner.area} · accepts{" "}
              {activePartner.accepts.map((category) => category.toLowerCase()).join(", ")} dishes
            </p>
            <p className="mt-1 text-[11px] text-muted">{activePartner.note}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="amber">Fictional organisation</Badge>
            <Badge tone="forest">Shared live data with the hotel</Badge>
          </div>
        </section>

        <section className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            Signed in as
          </span>
          {db.partners.map((partner) => (
            <Link
              key={partner.id}
              href={`/partner?partner=${partner.id}`}
              className={cx(
                "rounded-full border px-3 py-1.5 text-[11px] transition-colors",
                partner.id === activePartner.id
                  ? "border-forest-700 bg-forest-700 text-ivory"
                  : "border-line bg-paper text-ink-soft hover:border-line-strong",
              )}
            >
              {partner.name}
            </Link>
          ))}
        </section>

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Incoming requests" value={String(incoming.length)} hint="need a response" />
          <Stat label="Active collections" value={String(activeCollections.length)} hint="scheduled or collected" />
          <Stat label="Received (recorded)" value={`${completedKg.toFixed(1)} kg`} hint="demo history" />
          <Stat
            label="Completed requests"
            value={String(history.filter((request) => request.status === "completed").length)}
            hint="closed successfully"
          />
        </section>

        <section id="incoming">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-medium text-ink">Incoming surplus</h2>
            <span className="text-[11px] text-muted">
              Requests appear here only after the hotel manager approves them.
            </span>
          </div>
          {incoming.length === 0 ? (
            <Card className="p-5 text-sm text-muted">
              No requests waiting on {activePartner.name}. Approve a request on the{" "}
              <Link href="/app/redistribution" className="font-medium text-forest-700 hover:underline">
                hotel side
              </Link>{" "}
              and refresh this page to watch it arrive.
            </Card>
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {incoming.map((request) => (
                <RequestCard
                  key={request.id}
                  request={request}
                  partner={activePartner}
                  record={recordById.get(request.surplusRecordId)}
                  role="partner"
                />
              ))}
            </div>
          )}
        </section>

        <section id="active">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-medium text-ink">Active collections</h2>
            <Badge tone="sage">{activeCollections.length}</Badge>
          </div>
          {activeCollections.length === 0 ? (
            <Card className="p-5 text-sm text-muted">
              Nothing scheduled right now. Accepted requests move here with a collection window.
            </Card>
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {activeCollections.map((request) => (
                <RequestCard
                  key={request.id}
                  request={request}
                  partner={activePartner}
                  record={recordById.get(request.surplusRecordId)}
                  role="partner"
                />
              ))}
            </div>
          )}
        </section>

        <section id="history">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-medium text-ink">History</h2>
            <span className="text-[11px] text-muted">
              Completed and closed requests stay visible to both sides.
            </span>
          </div>
          {history.length === 0 ? (
            <Card className="p-5 text-sm text-muted">No closed requests with this partner yet.</Card>
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {history.map((request) => (
                <RequestCard
                  key={request.id}
                  request={request}
                  partner={activePartner}
                  record={recordById.get(request.surplusRecordId)}
                  role="partner"
                />
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper p-4">
          <p className="max-w-2xl text-[11px] leading-relaxed text-muted">
            <span className="font-semibold text-ink-soft">Demo notice:</span> every partner in this portal is
            fictional and no real organisation is contacted. Actions here update the same local dataset the
            hotel dashboard reads, which is how the two-sided workflow is demonstrated.
          </p>
          <Link href="/app" className={buttonClass("secondary", "sm")}>
            Back to hotel dashboard
          </Link>
        </section>
      </main>
    </div>
  );
}
