import Link from "next/link";
import { readDB } from "@/lib/store";
import { fmtKg, fmtLongDate } from "@/lib/format";
import { todayISO } from "@/lib/clock";
import { Badge, Card, Eyebrow, Stat, buttonClass } from "@/components/ui";
import { RequestCard } from "@/components/request-card";

export const dynamic = "force-dynamic";

export default async function RedistributionPage() {
  const db = await readDB();
  const partnerById = new Map(db.partners.map((partner) => [partner.id, partner]));
  const recordById = new Map(db.surplusRecords.map((record) => [record.id, record]));

  const awaitingApproval = db.requests.filter((request) => request.status === "awaiting_approval");
  const inCoordination = db.requests.filter((request) =>
    ["awaiting_partner", "collection_scheduled", "collected"].includes(request.status),
  );
  const history = db.requests.filter((request) => ["completed", "declined", "cancelled"].includes(request.status));
  const completedKg = db.requests
    .filter((request) => request.status === "completed")
    .reduce((sum, request) => sum + request.qtyKg, 0);

  const activeRecordIds = new Set(
    db.requests
      .filter((request) => !["completed", "declined", "cancelled"].includes(request.status))
      .map((request) => request.surplusRecordId),
  );
  const readyPool = db.surplusRecords.filter(
    (record) => record.safety.status === "verified" && !activeRecordIds.has(record.id),
  );

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Redistribution · {fmtLongDate(todayISO())}</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink sm:text-[36px]">
            One workflow, two sides
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            Every request below is visible in the partner portal in real time, because both sides read and
            write the same data. Approve a request here, then watch it move on the partner side.
          </p>
        </div>
        <Link href="/partner" className={buttonClass("secondary")}>
          Open partner portal →
        </Link>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Awaiting your approval" value={String(awaitingApproval.length)} hint="manager decision" />
        <Stat label="In coordination" value={String(inCoordination.length)} hint="partner-side activity" />
        <Stat label="Redistributed (recorded)" value={fmtKg(completedKg)} hint="demo history" />
        <Stat label="Verified, not yet requested" value={String(readyPool.length)} hint="ready to coordinate" />
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-medium text-ink">Awaiting your approval</h2>
          <Badge tone="amber">{awaitingApproval.length}</Badge>
        </div>
        {awaitingApproval.length === 0 ? (
          <Card className="p-5 text-sm text-muted">
            No request is waiting on you. Verify a surplus entry in{" "}
            <Link href="/app/surplus" className="font-medium text-forest-700 hover:underline">
              Surplus detection
            </Link>{" "}
            and prepare a redistribution request to start the workflow.
          </Card>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {awaitingApproval.map((request) => (
              <RequestCard
                key={request.id}
                request={request}
                partner={partnerById.get(request.partnerId)}
                record={recordById.get(request.surplusRecordId)}
                role="manager"
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-medium text-ink">In coordination</h2>
          <span className="text-[11px] text-muted">The partner portal shows this same list.</span>
        </div>
        {inCoordination.length === 0 ? (
          <Card className="p-5 text-sm text-muted">
            Nothing in coordination yet. Approved requests appear here the moment the partner side sees them.
          </Card>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {inCoordination.map((request) => (
              <RequestCard
                key={request.id}
                request={request}
                partner={partnerById.get(request.partnerId)}
                record={recordById.get(request.surplusRecordId)}
                role="manager"
              />
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-medium text-ink">Verified surplus pool</h2>
            <Link
              href="/app/surplus"
              className="text-[11px] font-medium text-forest-700 hover:underline"
            >
              Go to surplus detection →
            </Link>
          </div>
          {readyPool.length === 0 ? (
            <p className="mt-3 text-sm text-muted">
              Nothing is waiting to be requested. New verified entries will appear here.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {readyPool.map((record) => (
                <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="text-sm text-ink">
                      {record.qtyKg.toFixed(1)} kg {record.dishName.toLowerCase()}
                    </p>
                    <p className="text-[11px] text-muted">
                      Verified by {record.safety.verifiedBy ?? "—"} · service {record.serviceId}
                    </p>
                  </div>
                  <Link
                    href={`/app/surplus#record-${record.id}`}
                    className="text-[11px] font-medium text-forest-700 hover:underline"
                  >
                    Prepare request →
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="font-display text-lg font-medium text-ink">Closed requests</h2>
          {history.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Closed requests will be listed here.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {history.map((request) => (
                <li
                  key={request.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-ivory/50 px-3 py-2"
                >
                  <div>
                    <p className="text-[12px] text-ink">
                      {request.qtyKg.toFixed(1)} kg {request.dishName.toLowerCase()}
                    </p>
                    <p className="text-[10px] text-muted">
                      {partnerById.get(request.partnerId)?.name ?? "Demo partner"} · {request.code}
                    </p>
                  </div>
                  <Badge
                    tone={
                      request.status === "completed" ? "sage" : request.status === "declined" ? "danger" : "muted"
                    }
                  >
                    {request.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
    </div>
  );
}
