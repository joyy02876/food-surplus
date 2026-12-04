import Link from "next/link";
import { Badge, cx } from "@/components/ui";
import { RequestActions } from "@/components/request-actions";
import { requestStatusMeta, requestSteps } from "@/lib/status";
import { fmtDate, fmtKg, fmtTime } from "@/lib/format";
import type { Partner, RedistributionRequest, SurplusRecord } from "@/lib/types";

export function RequestCard({
  request,
  partner,
  record,
  role,
}: {
  request: RedistributionRequest;
  partner?: Partner;
  record?: SurplusRecord;
  role: "manager" | "partner";
}) {
  const meta = requestStatusMeta[request.status];
  const failed = ["declined", "cancelled"].includes(request.status);

  return (
    <article className="rounded-xl border border-line bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">
              {request.qtyKg.toFixed(1)} kg {request.dishName.toLowerCase()}
            </h3>
            <span className="font-mono text-[10px] text-muted">{request.code}</span>
          </div>
          <p className="mt-1 text-[11px] text-muted">
            {partner ? `${partner.name} · ${partner.area}` : "Demo partner"} · created{" "}
            {fmtDate(request.createdAt.slice(0, 10))} {fmtTime(request.createdAt)}
          </p>
        </div>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </div>

      {!failed ? (
        <div className="mt-3 flex items-center gap-1">
          {requestSteps.map((step, index) => {
            const active = index + 1 <= meta.step;
            return (
              <div key={step} className="flex flex-1 flex-col gap-1">
                <div
                  className={cx(
                    "h-1 rounded-full",
                    active ? "bg-forest-600" : "bg-sage-200",
                  )}
                />
                <span className={cx("text-[9px]", active ? "text-forest-700" : "text-muted/70")}>
                  {step}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-2 rounded-lg border border-line bg-ivory/60 px-3 py-2 text-[11px] text-muted">
          {meta.label}
          {request.events.length > 0 ? ` — ${request.events[request.events.length - 1].text}` : ""}
        </p>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-line bg-ivory/50 px-3 py-2">
          <p className="text-[9px] uppercase tracking-[0.1em] text-muted">Collection window</p>
          <p className="mt-0.5 text-[11px] text-ink">{request.window}</p>
        </div>
        <div className="rounded-lg border border-line bg-ivory/50 px-3 py-2">
          <p className="text-[9px] uppercase tracking-[0.1em] text-muted">Pickup</p>
          <p className="mt-0.5 text-[11px] leading-snug text-ink">{request.pickupLocation}</p>
        </div>
      </div>

      {record ? (
        <p className="mt-2 text-[11px] text-muted">
          {record.safety.verifiedBy
            ? `Safety verified by ${record.safety.verifiedBy} · prepared ${record.preparedAt} · ${record.storage}`
            : "Safety verification is recorded on the surplus entry."}
        </p>
      ) : null}

      {request.note ? (
        <p className="mt-2 rounded-lg border border-line bg-ivory/50 px-3 py-2 text-[11px] text-ink-soft">
          Note: {request.note}
        </p>
      ) : null}

      <details className="mt-2 text-[11px] text-muted">
        <summary className="cursor-pointer font-medium text-forest-700">
          Request history ({request.events.length})
        </summary>
        <ol className="mt-2 space-y-1.5 border-l border-sage-200 pl-3">
          {request.events.map((event, index) => (
            <li key={`${event.at}-${index}`}>
              <span className="tabular-nums text-muted">
                {fmtDate(event.at.slice(0, 10))} {fmtTime(event.at)}
              </span>{" "}
              · <span className="uppercase tracking-[0.06em] text-muted">{event.actor}</span> —{" "}
              <span className="text-ink-soft">{event.text}</span>
            </li>
          ))}
        </ol>
      </details>

      <RequestActions requestId={request.id} status={request.status} role={role} />

      {role === "manager" && request.status === "completed" ? (
        <p className="mt-3 flex items-center justify-between rounded-lg border border-[#c7d9ca] bg-[#e7efe6] px-3 py-2 text-[11px] text-[#2e6a4e]">
          <span>{fmtKg(request.qtyKg)} redistributed and logged for learning.</span>
          <Link href="/app/analytics" className="font-medium hover:underline">
            Impact →
          </Link>
        </p>
      ) : null}
    </article>
  );
}
