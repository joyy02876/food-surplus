import { AlertTriangle, Clock3, PackageCheck, ShieldAlert, ShoppingCart } from "lucide-react";
import { requirePageUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { DEMO_TODAY, fmtDate } from "@/lib/dates";
import { analyzeInventory, type StockStatus } from "@/lib/inventory";
import { fmtAed, fmtNum, fmtQty } from "@/lib/format";
import { stockStatusTone } from "@/lib/status";
import { Badge, Card, DemoNote, Stat } from "@/components/ui";
import { CreateProcurementButton } from "@/components/create-proposal-buttons";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<StockStatus, string> = {
  ok: "In stock",
  low: "Low stock",
  expiring: "Expiring soon",
  shortage: "Shortage",
  expired: "Expired",
};

export default async function InventoryPage() {
  const { hotel } = await requirePageUser();
  const db = await getDb();
  const analysis = analyzeInventory(db, hotel);
  const { counts, scope } = analysis;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-700">
          {scope.from} → {scope.to} · {scope.days.length} scheduled days
        </p>
        <h1 className="mt-1.5 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] text-ink">
          Inventory &amp; procurement
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">
          Every planned portion over the next {scope.days.length} days is exploded into ingredient needs and netted
          against usable, unexpired stock. Purchase quantities and costs below are computed from this property&apos;s
          own stock, supplier lead times and unit prices.
        </p>
      </div>

      <DemoNote>
        Sample stock and supplier data for {hotel.name}. Ingredient needs come from the saved meal plan ({fmtDate(scope.from)} –{" "}
        {fmtDate(scope.to)}). Nothing is ordered automatically — a procurement list is only recorded after manager
        approval.
      </DemoNote>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Total procurement cost"
          value={fmtAed(analysis.totalProcurementCost, 2)}
          hint={`${analysis.procurement.length} ingredient${analysis.procurement.length === 1 ? "" : "s"} short across ${analysis.bySupplier.length} supplier${analysis.bySupplier.length === 1 ? "" : "s"}`}
        />
        <Stat
          label="Expiring within 3 days"
          value={fmtNum(counts.expiring)}
          unit="ingredients"
          badge={<Badge tone={counts.expiring > 0 ? "amber" : "ok"}>AED {analysis.expiringValueAtRisk.toFixed(2)} at risk</Badge>}
          hint="Use or prioritise these first; they are consumed before the shortage calculation runs out."
        />
        <Stat
          label="Shortages to cover"
          value={fmtNum(counts.shortage)}
          unit="ingredients"
          badge={<Badge tone={counts.shortage > 0 ? "danger" : "ok"}>{counts.shortage > 0 ? "Buy needed" : "Fully covered"}</Badge>}
          hint="Required quantity exceeds usable stock inside the planning horizon."
        />
        <Stat
          label="Stock health"
          value={`${counts.ok} / ${counts.total}`}
          unit="in stock"
          badge={<Badge tone={counts.expired > 0 ? "danger" : "sage"}>{counts.expired} expired</Badge>}
          hint={`${counts.low} below reorder point · ${counts.expiring} expiring · ${counts.shortage} shortage`}
        />
      </div>

      {analysis.expiring.length > 0 ? (
        <Card className="border-amber-warn/30 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Expiry alerts</p>
              <h2 className="mt-1 font-display text-xl font-medium text-ink">Use these before they expire</h2>
            </div>
            <Badge tone="amber">
              <Clock3 size={12} /> 3-day horizon
            </Badge>
          </div>
          <ul className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {analysis.expiring.map((item) => (
              <li key={item.id} className="rounded-xl border border-amber-warn/25 bg-amber-soft px-3.5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-ink">{item.name}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-soft">{item.note}</p>
                  </div>
                  <Badge tone="amber" className="shrink-0">
                    {item.daysToExpiry <= 0 ? "Today" : `${item.daysToExpiry}d left`}
                  </Badge>
                </div>
                <p className="mt-2 text-[11px] text-ink-soft">
                  {fmtQty(item.stockQty, item.unit)} in stock · expires {fmtDate(item.expiresOn)} · value{" "}
                  <span className="font-semibold text-ink">{fmtAed(item.stockValue, 2)}</span> · planned need{" "}
                  {fmtQty(item.requiredQty, item.unit)}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">
            Expiry alerts fire when an item has stock on hand and expires within 3 days. If planned use exceeds what is
            usable in time, the shortage still appears in the procurement plan.
          </p>
        </Card>
      ) : null}

      <Card className="p-5">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Procurement plan</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">
              What to buy for {fmtDate(scope.from)} – {fmtDate(scope.to)}
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-soft">
              Only true shortfalls are listed: usable stock (unexpired) is netted against planned need first, and
              quantities are rounded up to pack-friendly units.
            </p>
          </div>
          <div className="shrink-0 space-y-2">
            <CreateProcurementButton />
            <p className="max-w-[260px] text-[11px] leading-relaxed text-muted">
              Approving a procurement proposal records the order list for managers only. No supplier order, payment or
              stock movement is sent.
            </p>
          </div>
        </div>

        {analysis.bySupplier.length === 0 ? (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-sage-50 px-3.5 py-3 text-xs text-ink-soft">
            <PackageCheck size={15} className="text-forest-600" />
            Usable stock covers every planned need in this horizon — nothing needs purchasing.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {analysis.bySupplier.map((group) => (
              <div key={group.supplierId} className="overflow-hidden rounded-xl border border-line">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-ivory px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <ShoppingCart size={14} className="text-navy-700" />
                    <p className="text-xs font-semibold text-ink">{group.supplier}</p>
                    <span className="text-[11px] text-muted">lead time {group.leadDays} day{group.leadDays === 1 ? "" : "s"}</span>
                  </div>
                  <p className="text-xs font-semibold text-ink">Subtotal {fmtAed(group.subtotal, 2)}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="border-b border-line bg-paper text-[10.5px] uppercase tracking-[0.1em] text-muted">
                      <tr>
                        <th className="px-3.5 py-2 font-semibold">Ingredient</th>
                        <th className="px-3 py-2 font-semibold">Buy</th>
                        <th className="px-3 py-2 font-semibold">Unit price</th>
                        <th className="px-3 py-2 font-semibold">Cost</th>
                        <th className="px-3 py-2 font-semibold">Needed by</th>
                        <th className="px-3 py-2 font-semibold">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {group.items.map((line) => (
                        <tr key={line.ingredientId} className="align-top">
                          <td className="px-3.5 py-2.5 font-medium text-ink">{line.name}</td>
                          <td className="px-3 py-2.5 font-semibold text-ink">{fmtQty(line.qty, line.unit)}</td>
                          <td className="px-3 py-2.5 text-ink-soft">{fmtAed(line.unitPrice, 2)}</td>
                          <td className="px-3 py-2.5 text-ink-soft">{fmtAed(line.cost, 2)}</td>
                          <td className="px-3 py-2.5 text-ink-soft">{fmtDate(line.neededBy)}</td>
                          <td className="max-w-[320px] px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">{line.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            <p className="text-right text-sm font-semibold text-ink">
              Total procurement cost: <span className="text-navy-800">{fmtAed(analysis.totalProcurementCost, 2)}</span>
            </p>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-col justify-between gap-2 px-5 pt-5 sm:flex-row sm:items-start">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Ingredient register</p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">All {counts.total} ingredients, stock to shelf</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <Badge tone="ok">{counts.ok} OK</Badge>
            <Badge tone="amber">{counts.low} low</Badge>
            <Badge tone="amber">{counts.expiring} expiring</Badge>
            <Badge tone="danger">{counts.shortage} shortage</Badge>
            {counts.expired > 0 ? <Badge tone="danger">{counts.expired} expired</Badge> : null}
          </div>
        </div>
        <div className="mt-4 max-h-[620px] overflow-auto">
          <table className="w-full min-w-[1080px] text-left text-xs">
            <thead className="sticky top-0 z-10 border-y border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Ingredient</th>
                <th className="px-3 py-2.5 font-semibold">Stock</th>
                <th className="px-3 py-2.5 font-semibold">Reorder point</th>
                <th className="px-3 py-2.5 font-semibold">Unit price</th>
                <th className="px-3 py-2.5 font-semibold">Supplier</th>
                <th className="px-3 py-2.5 font-semibold">Expires</th>
                <th className="px-3 py-2.5 font-semibold">Required ({scope.days.length}d)</th>
                <th className="px-3 py-2.5 font-semibold">Shortage</th>
                <th className="px-3 py-2.5 font-semibold">Purchase</th>
                <th className="px-5 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {analysis.ingredients.map((item) => (
                <tr
                  key={item.id}
                  className={
                    item.status === "expired" || item.status === "shortage"
                      ? "bg-danger-soft/40 align-top"
                      : item.status === "expiring" || item.status === "low"
                        ? "bg-amber-soft/40 align-top"
                        : "align-top"
                  }
                >
                  <td className="px-5 py-2.5">
                    <p className="font-medium text-ink">{item.name}</p>
                    <p className="mt-0.5 text-[10.5px] text-muted">{item.category}</p>
                  </td>
                  <td className="px-3 py-2.5 text-ink-soft">
                    {fmtQty(item.stockQty, item.unit)}
                    {item.status === "expired" && item.stockQty > 0 ? (
                      <span className="mt-0.5 block text-[10.5px] text-danger">excluded: expired</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtQty(item.minStock, item.unit)}</td>
                  <td className="px-3 py-2.5 text-ink-soft">{fmtAed(item.unitPrice, 2)}</td>
                  <td className="px-3 py-2.5 text-ink-soft">
                    {item.supplierName}
                    <span className="mt-0.5 block text-[10.5px] text-muted">{item.leadDays}d lead</span>
                  </td>
                  <td className="px-3 py-2.5 text-ink-soft">
                    {fmtDate(item.expiresOn)}
                    <span
                      className={
                        item.daysToExpiry < 0
                          ? "mt-0.5 block text-[10.5px] font-semibold text-danger"
                          : item.daysToExpiry <= 3
                            ? "mt-0.5 block text-[10.5px] font-semibold text-amber-warn"
                            : "mt-0.5 block text-[10.5px] text-muted"
                      }
                    >
                      {item.daysToExpiry < 0
                        ? `${Math.abs(item.daysToExpiry)}d ago`
                        : item.daysToExpiry === 0
                          ? "today"
                          : `in ${item.daysToExpiry}d`}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-ink-soft">{item.requiredQty > 0 ? fmtQty(item.requiredQty, item.unit) : "—"}</td>
                  <td className="px-3 py-2.5">
                    {item.shortageQty > 0 ? (
                      <span className="font-semibold text-danger">{fmtQty(item.shortageQty, item.unit)}</span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-ink-soft">
                    {item.purchaseQty > 0 ? (
                      <>
                        <span className="font-medium text-ink">{fmtQty(item.purchaseQty, item.unit)}</span>
                        <span className="mt-0.5 block text-[10.5px] text-muted">{fmtAed(item.purchaseCost, 2)}</span>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-5 py-2.5">
                    <Badge tone={stockStatusTone(item.status)}>{STATUS_LABEL[item.status]}</Badge>
                    <p className="mt-1 max-w-[210px] text-[10.5px] leading-relaxed text-muted">{item.note}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="rounded-2xl border border-line bg-paper px-5 py-4 text-xs leading-relaxed text-ink-soft">
        <p className="flex items-start gap-2">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-warn" />
          <span>
            <span className="font-semibold text-ink">How stock is counted:</span> expired stock is never treated as
            usable; expiring stock is usable only for needs due on or before its expiry date. Stock is not deducted
            automatically when a meal is served in this demo — closed-day production history is seeded sample data.
          </span>
        </p>
        {analysis.notes.length > 0 ? (
          <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
            {analysis.notes.map((note, index) => (
              <li key={index} className="flex gap-2">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-navy-600" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
