"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Circle,
  Loader2,
  Package,
  Plus,
  Save,
  Trash2,
  Truck,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { sendJson } from "@/lib/client";
import { DEMO_TODAY, MEALS, addDays, fmtDate } from "@/lib/dates";
import { fmtAed } from "@/lib/format";
import type { SetupData } from "@/lib/onboarding";
import { Badge, Card, buttonClass, cx, inputClass, labelClass } from "@/components/ui";

const STEPS = [
  { label: "Hotel profile", icon: Building2 },
  { label: "Suppliers", icon: Truck },
  { label: "Ingredients", icon: Package },
  { label: "Recipes & menu", icon: UtensilsCrossed },
  { label: "Service schedule", icon: CalendarDays },
  { label: "Review & finish", icon: CheckCircle2 },
];

const DATES = [0, 1, 2, 3].map((offset) => addDays(DEMO_TODAY, offset));

function dateBadge(expiresOn: string): { tone: "danger" | "amber" | null; text: string } {
  if (expiresOn < DEMO_TODAY) return { tone: "danger", text: "Expired" };
  if (expiresOn <= addDays(DEMO_TODAY, 3)) return { tone: "amber", text: "Expiring soon" };
  return { tone: null, text: "" };
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <label className={labelClass} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-[11px] leading-relaxed text-muted">{hint}</p> : null}
    </div>
  );
}

export function SetupWizard({ data, today, todayLabel }: { data: SetupData; today: string; todayLabel: string }) {
  const router = useRouter();
  const { hotel, suppliers, ingredients, recipes, schedule, progress, categories, units, courses } = data;

  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Step 1 — hotel profile
  const [pName, setPName] = useState(hotel.name);
  const [pCity, setPCity] = useState(hotel.city);
  const [pRooms, setPRooms] = useState(String(hotel.rooms));
  const [pLabel, setPLabel] = useState(hotel.scenario_title === "New workspace" ? "" : hotel.scenario_title);
  const [pNote, setPNote] = useState(hotel.scenario_note.startsWith("Custom workspace created") ? "" : hotel.scenario_note);
  const [pDaily, setPDaily] = useState(String(hotel.daily_budget));
  const [pWeekly, setPWeekly] = useState(String(hotel.weekly_budget));
  const [pBuffer, setPBuffer] = useState(String(Math.round(hotel.buffer_pct * 1000) / 10));

  // Step 2 — suppliers
  const [sName, setSName] = useState("");
  const [sCity, setSCity] = useState("");
  const [sLead, setSLead] = useState("2");

  // Step 3 — ingredients
  const [iName, setIName] = useState("");
  const [iCategory, setICategory] = useState<string>(categories[0] ?? "Produce");
  const [iUnit, setIUnit] = useState<string>(units[0] ?? "kg");
  const [iPrice, setIPrice] = useState("");
  const [iStock, setIStock] = useState("");
  const [iMin, setIMin] = useState("");
  const [iSupplier, setISupplier] = useState("");
  const [iExpiry, setIExpiry] = useState(addDays(DEMO_TODAY, 7));
  const effectiveSupplier = iSupplier || suppliers[0]?.id || "";

  // Step 4 — recipes
  const [rName, setRName] = useState("");
  const [rMeal, setRMeal] = useState<string>("Breakfast");
  const [rCourse, setRCourse] = useState<string>("Main");
  const [rNote, setRNote] = useState("");
  const [lines, setLines] = useState<Array<{ key: number; ingredientId: string; qty: string }>>([
    { key: 1, ingredientId: "", qty: "" },
  ]);
  const [lineSeq, setLineSeq] = useState(2);

  // Step 5 — schedule
  const [sched, setSched] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const cell of schedule) out[`${cell.date}|${cell.mealType}`] = cell.expectedGuests === null ? "" : String(cell.expectedGuests);
    return out;
  });

  const ingById = useMemo(() => new Map(ingredients.map((item) => [item.id, item])), [ingredients]);

  const done = [
    hotel.name.length >= 2 && hotel.city.length >= 2 && hotel.rooms >= 1,
    progress.counts.suppliers > 0,
    progress.counts.ingredients > 0,
    progress.counts.recipes > 0,
    progress.counts.scheduledServices > 0,
    Boolean(progress.completedAt),
  ];

  const go = (next: number) => {
    setStep(Math.max(0, Math.min(STEPS.length - 1, next)));
    setError(null);
    setMessage(null);
  };

  const run = async (
    key: string,
    payload: Record<string, unknown>,
    opts: { advanceTo?: number } = {},
  ): Promise<boolean> => {
    setBusy(key);
    setError(null);
    setMessage(null);
    const res = await sendJson("/api/setup", payload);
    setBusy(null);
    if (!res.ok) {
      setError(res.error ?? "That could not be saved. Please try again.");
      return false;
    }
    const body = (res.data ?? {}) as { message?: string };
    setMessage(body.message ?? "Saved.");
    router.refresh();
    if (opts.advanceTo !== undefined) setStep(opts.advanceTo);
    return true;
  };

  // ---------- handlers ----------

  const saveProfile = async () => {
    const roomsNum = Number(pRooms);
    const dailyNum = Number(pDaily);
    const weeklyNum = Number(pWeekly);
    const bufferNum = Number(pBuffer);
    if (!Number.isInteger(roomsNum) || roomsNum < 1 || roomsNum > 5000) {
      setError("Rooms must be a whole number between 1 and 5,000.");
      return;
    }
    if (!Number.isFinite(dailyNum) || !Number.isFinite(weeklyNum) || !Number.isFinite(bufferNum)) {
      setError("Budgets and the safety buffer must be numbers.");
      return;
    }
    await run(
      "profile",
      {
        action: "profile",
        name: pName,
        city: pCity,
        rooms: roomsNum,
        label: pLabel,
        note: pNote,
        dailyBudget: dailyNum,
        weeklyBudget: weeklyNum,
        bufferPct: bufferNum / 100,
      },
      { advanceTo: 1 },
    );
  };

  const addSupplier = async () => {
    const ok = await run("add_supplier", { action: "add_supplier", name: sName, city: sCity, leadDays: Number(sLead) });
    if (ok) {
      setSName("");
      setSCity("");
      setSLead("2");
    }
  };

  const deleteSupplier = async (id: string) => {
    await run(`del_supplier:${id}`, { action: "delete_supplier", id });
  };

  const addIngredient = async () => {
    const ok = await run("add_ingredient", {
      action: "add_ingredient",
      name: iName,
      category: iCategory,
      unit: iUnit,
      unitPrice: Number(iPrice),
      stockQty: iStock.trim() === "" ? 0 : Number(iStock),
      minStock: iMin.trim() === "" ? 0 : Number(iMin),
      supplierId: effectiveSupplier,
      expiresOn: iExpiry,
    });
    if (ok) {
      setIName("");
      setIPrice("");
      setIStock("");
      setIMin("");
    }
  };

  const deleteIngredient = async (id: string) => {
    await run(`del_ing:${id}`, { action: "delete_ingredient", id });
  };

  const recipeCost = lines.reduce((sum, line) => {
    const ing = ingById.get(line.ingredientId);
    const qty = Number(line.qty);
    return sum + (ing && Number.isFinite(qty) && qty > 0 ? qty * ing.unit_price : 0);
  }, 0);

  const updateLine = (key: number, patch: Partial<{ ingredientId: string; qty: string }>) => {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const addRecipe = async () => {
    const items = lines
      .filter((line) => line.ingredientId !== "" || line.qty.trim() !== "")
      .map((line) => ({ ingredientId: line.ingredientId, qty: Number(line.qty) }));
    if (items.length === 0) {
      setError("Add at least one ingredient line with a quantity.");
      return;
    }
    if (items.some((item) => !item.ingredientId || !Number.isFinite(item.qty) || item.qty <= 0)) {
      setError("Every line needs an ingredient and a quantity above 0.");
      return;
    }
    const ids = items.map((item) => item.ingredientId);
    if (new Set(ids).size !== ids.length) {
      setError("Each ingredient can appear only once — combine the quantities into one line.");
      return;
    }
    const ok = await run("add_recipe", {
      action: "add_recipe",
      name: rName,
      mealType: rMeal,
      course: rCourse,
      note: rNote,
      items,
    });
    if (ok) {
      setRName("");
      setRNote("");
      setLines([{ key: lineSeq + 1, ingredientId: "", qty: "" }]);
      setLineSeq((n) => n + 2);
    }
  };

  const deleteRecipe = async (id: string) => {
    await run(`del_rec:${id}`, { action: "delete_recipe", id });
  };

  const saveSchedule = async () => {
    const entries: Array<{ date: string; mealType: string; expectedGuests: number }> = [];
    for (const date of DATES) {
      for (const meal of MEALS) {
        const raw = (sched[`${date}|${meal}`] ?? "").trim();
        const value = raw === "" ? 0 : Number(raw);
        if (!Number.isInteger(value) || value < 0 || value > 20000) {
          setError(`${meal} on ${fmtDate(date)}: expected guests must be a whole number between 0 and 20,000.`);
          return;
        }
        entries.push({ date, mealType: meal, expectedGuests: value });
      }
    }
    await run("schedule", { action: "schedule", entries });
  };

  const completeSetup = async () => {
    const ok = await run("complete", { action: "complete" });
    if (ok) {
      router.push("/app");
      router.refresh();
    }
  };

  const openDashboard = () => {
    router.push("/app");
    router.refresh();
  };

  const stepHint = [
    `${hotel.name} · ${fmtDate(today)} (${todayLabel})`,
  ];

  return (
    <div className="space-y-5">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {STEPS.map((item, index) => {
          const Icon = item.icon;
          const active = index === step;
          return (
            <li key={item.label}>
              <button
                type="button"
                onClick={() => go(index)}
                aria-current={active ? "step" : undefined}
                className={cx(
                  "flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors",
                  active
                    ? "border-navy-800 bg-navy-900 text-paper"
                    : "border-line-strong bg-paper text-ink-soft hover:border-navy-600/40",
                )}
              >
                {done[index] ? (
                  <CheckCircle2 size={15} className={cx("shrink-0", active ? "text-sage-200" : "text-forest-600")} />
                ) : (
                  <Icon size={15} className={cx("shrink-0", active ? "text-sage-200" : "text-muted")} />
                )}
                <span className="min-w-0">
                  <span className={cx("block text-[10px] font-semibold uppercase tracking-[0.12em]", active ? "text-sage-200/80" : "text-muted")}>
                    Step {index + 1}
                  </span>
                  <span className="block truncate text-xs font-medium">{item.label}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <Card className="p-5 sm:p-6">
        {error ? (
          <p className="mb-4 flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger" role="alert">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span>{error}</span>
          </p>
        ) : null}
        {message ? (
          <p className="mb-4 flex items-start gap-2 rounded-xl border border-[#c7d9ca] bg-[#e7efe6] px-3 py-2 text-xs leading-relaxed text-[#2e6a4e]" role="status">
            <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> <span>{message}</span>
          </p>
        ) : null}

        {/* ------------------------------ STEP 1 ------------------------------ */}
        {step === 0 ? (
          <div className="space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Step 1 of 5 · Hotel profile &amp; budgets</p>
              <h2 className="mt-1 font-display text-2xl font-medium text-ink">Tell us about {pName || "your hotel"}</h2>
              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-soft">
                These details appear in the sidebar, on every report and inside the AI assistant&apos;s answers. The
                budgets and safety buffer drive the Overview, the optimizer and the forecasts — you can change them
                any time in Settings.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Hotel name" htmlFor="setup-name">
                <input id="setup-name" className={inputClass} value={pName} onChange={(e) => setPName(e.target.value)} maxLength={80} />
              </Field>
              <Field label="City" htmlFor="setup-city">
                <input id="setup-city" className={inputClass} value={pCity} onChange={(e) => setPCity(e.target.value)} maxLength={60} />
              </Field>
              <Field label="Rooms" htmlFor="setup-rooms">
                <input id="setup-rooms" type="number" min={1} max={5000} step={1} className={inputClass} value={pRooms} onChange={(e) => setPRooms(e.target.value)} />
              </Field>
              <Field
                label="Workspace label (optional)"
                htmlFor="setup-label"
                hint="Short tag shown under the hotel name in the sidebar, e.g. “Beach resort · all-inclusive”."
              >
                <input id="setup-label" className={inputClass} value={pLabel} onChange={(e) => setPLabel(e.target.value)} maxLength={60} placeholder="Custom workspace" />
              </Field>
              <div className="sm:col-span-2">
                <Field label="About this property (optional)" htmlFor="setup-note" hint="One line shown on the Overview under the greeting.">
                  <input id="setup-note" className={inputClass} value={pNote} onChange={(e) => setPNote(e.target.value)} maxLength={240} placeholder="e.g. 120-room city hotel with one all-day restaurant." />
                </Field>
              </div>
              <Field label="Daily food budget (AED)" htmlFor="setup-daily" hint="The target food cost for one day across all meals.">
                <input id="setup-daily" type="number" min={100} step={50} className={inputClass} value={pDaily} onChange={(e) => setPDaily(e.target.value)} />
              </Field>
              <Field label="Weekly food budget (AED)" htmlFor="setup-weekly" hint="Used for the weekly budget check on the Overview and in the assistant.">
                <input id="setup-weekly" type="number" min={500} step={100} className={inputClass} value={pWeekly} onChange={(e) => setPWeekly(e.target.value)} />
              </Field>
              <Field
                label="Forecast safety buffer (%)"
                htmlFor="setup-buffer"
                hint="Extra production on top of forecast consumption: recommended = forecast × (1 + buffer), rounded up to 5s."
              >
                <input id="setup-buffer" type="number" min={0} max={50} step={0.5} className={inputClass} value={pBuffer} onChange={(e) => setPBuffer(e.target.value)} />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <button type="button" className={buttonClass("primary", "md")} disabled={busy !== null} onClick={() => void saveProfile()}>
                {busy === "profile" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {busy === "profile" ? "Saving…" : "Save profile & continue"}
              </button>
              <span className="text-[11px] text-muted">Next: suppliers that deliver your ingredients.</span>
            </div>
          </div>
        ) : null}

        {/* ------------------------------ STEP 2 ------------------------------ */}
        {step === 1 ? (
          <div className="space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Step 2 of 5 · Suppliers</p>
              <h2 className="mt-1 font-display text-2xl font-medium text-ink">Who supplies your kitchen?</h2>
              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-soft">
                Add each supplier you buy from. The lead time (days between placing an order and delivery) decides the
                &ldquo;needed by&rdquo; priority in the procurement plan and the expiry warnings on Inventory.
              </p>
            </div>
            <form
              className="grid grid-cols-1 gap-3 rounded-2xl border border-line bg-ivory/60 p-4 sm:grid-cols-[1.4fr_1fr_0.7fr_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                void addSupplier();
              }}
            >
              <Field label="Supplier name" htmlFor="sup-name">
                <input id="sup-name" className={inputClass} value={sName} onChange={(e) => setSName(e.target.value)} placeholder="e.g. Gulf Fresh Produce" maxLength={80} required />
              </Field>
              <Field label="City" htmlFor="sup-city">
                <input id="sup-city" className={inputClass} value={sCity} onChange={(e) => setSCity(e.target.value)} placeholder={hotel.city} maxLength={60} />
              </Field>
              <Field label="Lead time (days)" htmlFor="sup-lead">
                <input id="sup-lead" type="number" min={0} max={14} step={1} className={inputClass} value={sLead} onChange={(e) => setSLead(e.target.value)} required />
              </Field>
              <button type="submit" className={buttonClass("primary", "md")} disabled={busy !== null}>
                {busy === "add_supplier" ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                Add supplier
              </button>
            </form>
            {suppliers.length === 0 ? (
              <p className="rounded-xl border border-line bg-paper px-4 py-3 text-xs leading-relaxed text-ink-soft">
                No suppliers yet. Add the first one above — you will need at least one before you can register ingredients.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-line bg-paper">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="border-b border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Supplier</th>
                      <th className="px-3 py-2 font-semibold">City</th>
                      <th className="px-3 py-2 font-semibold">Lead time</th>
                      <th className="px-3 py-2 font-semibold">Ingredients supplied</th>
                      <th className="px-3 py-2 text-right font-semibold">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {suppliers.map((supplier) => (
                      <tr key={supplier.id}>
                        <td className="px-3 py-2.5 font-medium text-ink">{supplier.name}</td>
                        <td className="px-3 py-2.5 text-ink-soft">{supplier.city}</td>
                        <td className="px-3 py-2.5 text-ink-soft">{supplier.lead_days} day{supplier.lead_days === 1 ? "" : "s"}</td>
                        <td className="px-3 py-2.5 text-ink-soft">{supplier.ingredientCount}</td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            className={buttonClass("ghost", "sm")}
                            disabled={busy !== null}
                            onClick={() => void deleteSupplier(supplier.id)}
                            aria-label={`Remove ${supplier.name}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {/* ------------------------------ STEP 3 ------------------------------ */}
        {step === 2 ? (
          <div className="space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Step 3 of 5 · Ingredients</p>
              <h2 className="mt-1 font-display text-2xl font-medium text-ink">Build your ingredient register</h2>
              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-soft">
                Every ingredient carries what you have on hand, what it costs per unit, where it expires and the
                reorder point. These prices are the real cost basis for every recipe, forecast and optimization result.
              </p>
            </div>
            {suppliers.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-warn/25 bg-amber-soft px-4 py-3 text-xs text-ink-soft">
                <span>Add at least one supplier first — every ingredient is linked to the supplier you buy it from.</span>
                <button type="button" className={buttonClass("secondary", "sm")} onClick={() => go(1)}>
                  <ArrowLeft size={13} /> Go to Suppliers
                </button>
              </div>
            ) : (
              <form
                className="grid grid-cols-2 gap-3 rounded-2xl border border-line bg-ivory/60 p-4 sm:grid-cols-4 lg:grid-cols-8"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addIngredient();
                }}
              >
                <div className="col-span-2">
                  <Field label="Ingredient" htmlFor="ing-name">
                    <input id="ing-name" className={inputClass} value={iName} onChange={(e) => setIName(e.target.value)} placeholder="e.g. Olive oil" maxLength={80} required />
                  </Field>
                </div>
                <Field label="Category" htmlFor="ing-cat">
                  <select id="ing-cat" className={inputClass} value={iCategory} onChange={(e) => setICategory(e.target.value)}>
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Unit" htmlFor="ing-unit">
                  <select id="ing-unit" className={inputClass} value={iUnit} onChange={(e) => setIUnit(e.target.value)}>
                    {units.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Unit price (AED)" htmlFor="ing-price">
                  <input id="ing-price" type="number" min={0.01} step={0.01} className={inputClass} value={iPrice} onChange={(e) => setIPrice(e.target.value)} placeholder="0.00" required />
                </Field>
                <Field label="Stock on hand" htmlFor="ing-stock">
                  <input id="ing-stock" type="number" min={0} step={0.1} className={inputClass} value={iStock} onChange={(e) => setIStock(e.target.value)} placeholder="0" />
                </Field>
                <Field label="Reorder point" htmlFor="ing-min">
                  <input id="ing-min" type="number" min={0} step={0.1} className={inputClass} value={iMin} onChange={(e) => setIMin(e.target.value)} placeholder="0" />
                </Field>
                <Field label="Expires on" htmlFor="ing-exp">
                  <input id="ing-exp" type="date" className={inputClass} value={iExpiry} onChange={(e) => setIExpiry(e.target.value)} required />
                </Field>
                <div className="col-span-2 sm:col-span-3">
                  <Field label="Supplier" htmlFor="ing-sup">
                    <select id="ing-sup" className={inputClass} value={effectiveSupplier} onChange={(e) => setISupplier(e.target.value)}>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.lead_days}d lead)
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className="col-span-2 flex items-end sm:col-span-5">
                  <button type="submit" className={buttonClass("primary", "md")} disabled={busy !== null}>
                    {busy === "add_ingredient" ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    Add ingredient
                  </button>
                </div>
              </form>
            )}
            {ingredients.length === 0 ? (
              <p className="rounded-xl border border-line bg-paper px-4 py-3 text-xs leading-relaxed text-ink-soft">
                No ingredients yet. Stock on hand is used for the inventory checks: expired stock is excluded, items
                within 3 days of expiry raise an alert, and purchasing is only proposed when usable stock falls short of
                what your planned menu needs.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-line bg-paper">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Ingredient</th>
                      <th className="px-3 py-2 font-semibold">Stock</th>
                      <th className="px-3 py-2 font-semibold">Reorder point</th>
                      <th className="px-3 py-2 font-semibold">Unit price</th>
                      <th className="px-3 py-2 font-semibold">Supplier</th>
                      <th className="px-3 py-2 font-semibold">Expires</th>
                      <th className="px-3 py-2 text-right font-semibold">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {ingredients.slice(0, 60).map((item) => {
                      const badge = dateBadge(item.expires_on);
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-ink">{item.name}</p>
                            <p className="mt-0.5 text-[10.5px] text-muted">{item.category}</p>
                          </td>
                          <td className="px-3 py-2.5 text-ink-soft">
                            {item.stock_qty} {item.unit}
                          </td>
                          <td className="px-3 py-2.5 text-ink-soft">
                            {item.min_stock} {item.unit}
                          </td>
                          <td className="px-3 py-2.5 text-ink-soft">
                            {fmtAed(item.unit_price, 2)} / {item.unit}
                          </td>
                          <td className="px-3 py-2.5 text-ink-soft">{item.supplierName}</td>
                          <td className="px-3 py-2.5 text-ink-soft">
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              {fmtDate(item.expires_on)}
                              {badge.tone ? <Badge tone={badge.tone}>{badge.text}</Badge> : null}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              className={buttonClass("ghost", "sm")}
                              disabled={busy !== null}
                              onClick={() => void deleteIngredient(item.id)}
                              aria-label={`Remove ${item.name}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {ingredients.length > 60 ? (
                  <p className="border-t border-line px-3 py-2 text-[11px] text-muted">
                    Showing the first 60 of {ingredients.length} ingredients — the full register is on the Inventory page.
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : null}

        {/* ------------------------------ STEP 4 ------------------------------ */}
        {step === 3 ? (
          <div className="space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Step 4 of 5 · Recipes &amp; menu</p>
              <h2 className="mt-1 font-display text-2xl font-medium text-ink">Add your dishes and what goes into them</h2>
              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-soft">
                Each recipe belongs to a meal (Breakfast, Lunch or Dinner) and a course. List the ingredients and the
                quantity one portion uses — the cost per portion is calculated live from your ingredient prices and is
                what Meal Planning, Forecasting and the budget optimizer use.
              </p>
            </div>
            {ingredients.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-warn/25 bg-amber-soft px-4 py-3 text-xs text-ink-soft">
                <span>Add ingredients first — a recipe is built from the ingredients in your register.</span>
                <button type="button" className={buttonClass("secondary", "sm")} onClick={() => go(2)}>
                  <ArrowLeft size={13} /> Go to Ingredients
                </button>
              </div>
            ) : (
              <form
                className="space-y-4 rounded-2xl border border-line bg-ivory/60 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addRecipe();
                }}
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="lg:col-span-2">
                    <Field label="Recipe name" htmlFor="rec-name">
                      <input id="rec-name" className={inputClass} value={rName} onChange={(e) => setRName(e.target.value)} placeholder="e.g. Shakshuka with flatbread" maxLength={80} required />
                    </Field>
                  </div>
                  <Field label="Meal" htmlFor="rec-meal">
                    <select id="rec-meal" className={inputClass} value={rMeal} onChange={(e) => setRMeal(e.target.value)}>
                      {MEALS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Course" htmlFor="rec-course">
                    <select id="rec-course" className={inputClass} value={rCourse} onChange={(e) => setRCourse(e.target.value)}>
                      {courses.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div>
                  <p className={labelClass}>Ingredients for one portion</p>
                  <div className="space-y-2">
                    {lines.map((line) => {
                      const ing = ingById.get(line.ingredientId);
                      return (
                        <div key={line.key} className="grid grid-cols-[1fr_110px_auto] items-center gap-2 sm:grid-cols-[1.6fr_130px_90px_auto]">
                          <select
                            aria-label="Ingredient"
                            className={inputClass}
                            value={line.ingredientId}
                            onChange={(e) => updateLine(line.key, { ingredientId: e.target.value })}
                          >
                            <option value="">Choose an ingredient…</option>
                            {ingredients.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name} ({item.unit})
                              </option>
                            ))}
                          </select>
                          <input
                            aria-label="Quantity per portion"
                            type="number"
                            min={0.001}
                            step={0.01}
                            className={inputClass}
                            value={line.qty}
                            onChange={(e) => updateLine(line.key, { qty: e.target.value })}
                            placeholder="Qty"
                          />
                          <span className="hidden text-[11px] text-muted sm:block">{ing ? ing.unit : "unit"}</span>
                          <button
                            type="button"
                            className={buttonClass("ghost", "sm")}
                            onClick={() => setLines((current) => (current.length > 1 ? current.filter((l) => l.key !== line.key) : current))}
                            aria-label="Remove ingredient line"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      className={buttonClass("secondary", "sm")}
                      onClick={() => {
                        setLines((current) => [...current, { key: lineSeq, ingredientId: "", qty: "" }]);
                        setLineSeq((n) => n + 1);
                      }}
                    >
                      <Plus size={13} /> Add ingredient line
                    </button>
                    <span className="text-[11px] text-muted">
                      Quantity is per single portion, in the ingredient&apos;s unit.
                    </span>
                  </div>
                </div>
                <Field label="Note (optional)" htmlFor="rec-note">
                  <input id="rec-note" className={inputClass} value={rNote} onChange={(e) => setRNote(e.target.value)} placeholder="e.g. Served with a side salad." maxLength={240} />
                </Field>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                  <p className="text-xs text-ink-soft">
                    Estimated cost per portion:{" "}
                    <span className="font-semibold text-ink">{fmtAed(recipeCost, 2)}</span>
                    <span className="text-muted"> (from current ingredient prices)</span>
                  </p>
                  <button type="submit" className={buttonClass("primary", "md")} disabled={busy !== null}>
                    {busy === "add_recipe" ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    Add recipe
                  </button>
                </div>
              </form>
            )}

            {recipes.length > 0 ? (
              <div className="space-y-3">
                {MEALS.map((meal) => {
                  const list = recipes.filter((recipe) => recipe.meal_type === meal);
                  if (list.length === 0) return null;
                  return (
                    <div key={meal} className="overflow-hidden rounded-xl border border-line bg-paper">
                      <p className="flex items-center justify-between gap-2 border-b border-line bg-ivory px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                        <span>{meal} menu</span>
                        <span>{list.length} recipe{list.length === 1 ? "" : "s"}</span>
                      </p>
                      <table className="w-full text-left text-xs">
                        <thead className="text-[10px] uppercase tracking-[0.1em] text-muted">
                          <tr>
                            <th className="px-3 py-1.5 font-semibold">Dish</th>
                            <th className="px-3 py-1.5 font-semibold">Cost / portion</th>
                            <th className="px-3 py-1.5 font-semibold">Ingredients</th>
                            <th className="px-3 py-1.5 text-right font-semibold">Remove</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line align-top">
                          {list.map((recipe) => (
                            <tr key={recipe.id}>
                              <td className="px-3 py-2.5">
                                <p className="font-medium text-ink">{recipe.name}</p>
                                <p className="mt-0.5 text-[10.5px] text-muted">{recipe.course}</p>
                              </td>
                              <td className="px-3 py-2.5 font-medium text-ink">{fmtAed(recipe.costPerPortion, 2)}</td>
                              <td className="max-w-[420px] px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">{recipe.itemSummary || "—"}</td>
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  type="button"
                                  className={buttonClass("ghost", "sm")}
                                  disabled={busy !== null}
                                  onClick={() => void deleteRecipe(recipe.id)}
                                  aria-label={`Remove ${recipe.name}`}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-xl border border-line bg-paper px-4 py-3 text-xs leading-relaxed text-ink-soft">
                No recipes yet. A recipe needs at least one ingredient line. Tip: add one dish per meal first — Breakfast,
                Lunch and Dinner — so every service on the next step has something to plan.
              </p>
            )}
          </div>
        ) : null}

        {/* ------------------------------ STEP 5 ------------------------------ */}
        {step === 4 ? (
          <div className="space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Step 5 of 5 · Service schedule</p>
              <h2 className="mt-1 font-display text-2xl font-medium text-ink">Expected guests for the next four days</h2>
              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-soft">
                Enter the number of guests you expect for each meal over {fmtDate(DATES[0])} → {fmtDate(DATES[DATES.length - 1])}.
                These become the scheduled services that Meal Planning and Inventory plan against. Leave a cell blank or
                0 for a meal you do not serve — it removes that service.
              </p>
            </div>
            <div className="overflow-x-auto rounded-xl border border-line bg-paper">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="border-b border-line bg-ivory text-[10.5px] uppercase tracking-[0.1em] text-muted">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Date</th>
                    {MEALS.map((meal) => (
                      <th key={meal} className="px-3 py-2 font-semibold">{meal} guests</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {DATES.map((date) => (
                    <tr key={date}>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-ink">{fmtDate(date)}</p>
                        <p className="mt-0.5 text-[10.5px] text-muted">
                          {date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : date}
                        </p>
                      </td>
                      {MEALS.map((meal) => (
                        <td key={meal} className="px-3 py-2">
                          <input
                            aria-label={`${meal} expected guests on ${date}`}
                            type="number"
                            min={0}
                            max={20000}
                            step={1}
                            className={inputClass}
                            value={sched[`${date}|${meal}`] ?? ""}
                            onChange={(e) => setSched((current) => ({ ...current, [`${date}|${meal}`]: e.target.value }))}
                            placeholder="0"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={buttonClass("primary", "md")} disabled={busy !== null} onClick={() => void saveSchedule()}>
                {busy === "schedule" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {busy === "schedule" ? "Saving…" : "Save service schedule"}
              </button>
              <span className="text-[11px] leading-relaxed text-muted">
                {progress.counts.scheduledServices} service{progress.counts.scheduledServices === 1 ? "" : "s"} currently scheduled. New
                workspaces start with no closed history — forecasting becomes available once a meal has at least 2 closed
                services recorded in Waste Intelligence.
              </span>
            </div>
          </div>
        ) : null}

        {/* ------------------------------ STEP 6 ------------------------------ */}
        {step === 5 ? (
          <div className="space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Review &amp; finish</p>
              <h2 className="mt-1 font-display text-2xl font-medium text-ink">Your workspace at a glance</h2>
              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-soft">
                Check that every block has what it needs. You can complete setup and open the dashboard once suppliers,
                ingredients, recipes and at least one scheduled service exist — nothing is locked afterwards, this guide
                stays available.
              </p>
            </div>
            <ul className="space-y-2.5">
              <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper px-4 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-xs font-semibold text-ink">
                    <CheckCircle2 size={14} className="text-forest-600" /> Hotel profile &amp; budgets
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
                    {hotel.name} · {hotel.city} · {hotel.rooms} rooms · {fmtAed(hotel.daily_budget, 0)} daily / {fmtAed(hotel.weekly_budget, 0)} weekly budget ·{" "}
                    {(hotel.buffer_pct * 100).toFixed(1)}% safety buffer
                  </p>
                </div>
                <button type="button" className={buttonClass("secondary", "sm")} onClick={() => go(0)}>Edit</button>
              </li>
              {(
                [
                  {
                    ok: progress.counts.suppliers > 0,
                    title: "Suppliers",
                    detail: progress.counts.suppliers > 0 ? `${progress.counts.suppliers} supplier${progress.counts.suppliers === 1 ? "" : "s"} registered.` : "No suppliers yet.",
                    missing: "Add at least one supplier",
                    step: 1,
                  },
                  {
                    ok: progress.counts.ingredients > 0,
                    title: "Ingredients",
                    detail:
                      progress.counts.ingredients > 0
                        ? `${progress.counts.ingredients} ingredient${progress.counts.ingredients === 1 ? "" : "s"} with stock, prices, suppliers and expiry dates.`
                        : "No ingredients yet.",
                    missing: "Add at least one ingredient",
                    step: 2,
                  },
                  {
                    ok: progress.counts.recipes > 0,
                    title: "Recipes & menu",
                    detail:
                      progress.counts.recipes > 0
                        ? `${progress.counts.recipes} recipe${progress.counts.recipes === 1 ? "" : "s"} — ${MEALS.map((m) => `${m} ${recipes.filter((r) => r.meal_type === m).length}`).join(" · ")}.`
                        : "No recipes yet.",
                    missing: "Add at least one recipe",
                    step: 3,
                  },
                  {
                    ok: progress.counts.scheduledServices > 0,
                    title: "Service schedule",
                    detail:
                      progress.counts.scheduledServices > 0
                        ? `${progress.counts.scheduledServices} scheduled service${progress.counts.scheduledServices === 1 ? "" : "s"} across ${fmtDate(DATES[0])} → ${fmtDate(DATES[DATES.length - 1])}.`
                        : "No services scheduled yet.",
                    missing: "Schedule at least one meal service",
                    step: 4,
                  },
                ] as const
              ).map((row) => (
                <li key={row.title} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper px-4 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-xs font-semibold text-ink">
                      {row.ok ? <CheckCircle2 size={14} className="text-forest-600" /> : <Circle size={14} className="text-amber-warn" />}
                      {row.title}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">{row.detail}</p>
                  </div>
                  <button type="button" className={buttonClass("secondary", "sm")} onClick={() => go(row.step)}>
                    {row.ok ? "Edit" : "Fix"}
                  </button>
                </li>
              ))}
            </ul>

            {progress.completedAt ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#c7d9ca] bg-[#e7efe6] px-4 py-3 text-xs leading-relaxed text-[#2e6a4e]">
                <span className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                  Setup was completed and saved. Everything you add here still updates the workspace immediately.
                </span>
                <button type="button" className={buttonClass("primary", "md")} onClick={openDashboard}>
                  Open dashboard <ArrowRight size={14} />
                </button>
              </div>
            ) : (
              <div className="space-y-3 border-t border-line pt-4">
                {progress.ready ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" className={buttonClass("primary", "md")} disabled={busy !== null} onClick={() => void completeSetup()}>
                      {busy === "complete" ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                      {busy === "complete" ? "Finishing…" : "Complete setup & open dashboard"}
                    </button>
                    <button type="button" className={buttonClass("ghost", "md")} onClick={openDashboard}>
                      Open dashboard without finishing
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-warn/25 bg-amber-soft px-4 py-3 text-xs leading-relaxed text-ink-soft">
                    <p className="font-semibold text-ink">A few details are still missing before setup can be completed:</p>
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                      {progress.missing.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                    <button type="button" className={`${buttonClass("ghost", "sm")} mt-1 -ml-2`} onClick={openDashboard}>
                      Open dashboard without finishing <ArrowRight size={12} />
                    </button>
                  </div>
                )}
                <div className="rounded-xl bg-ivory px-4 py-3 text-[11px] leading-relaxed text-ink-soft">
                  <p className="font-semibold text-ink">What happens after setup</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5">
                    <li>
                      <span className="font-medium text-ink">Forecasting</span> needs at least 2 closed services per meal before it
                      recommends production. Until then it explains what data is missing rather than guessing.
                    </li>
                    <li>
                      <span className="font-medium text-ink">Waste Intelligence</span> is where you record actual produced, consumed and
                      discarded portions — each entry builds the history forecasts and waste trends use.
                    </li>
                    <li>
                      <span className="font-medium text-ink">Meal Planning</span> and the budget optimizer work as soon as you have recipes
                      and a scheduled service; every change is saved only when you save it or approve a proposal.
                    </li>
                    <li>
                      <span className="font-medium text-ink">Inventory</span> nets your real stock against the planned menu and only
                      proposes purchases where usable stock falls short.
                    </li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Card>

      {step < STEPS.length - 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={buttonClass("secondary", "md")} disabled={step === 0} onClick={() => go(step - 1)}>
            <ArrowLeft size={14} /> Back
          </button>
          <span className="hidden text-[11px] text-muted sm:inline">{stepHint[0]}</span>
          <button type="button" className={buttonClass("secondary", "md")} onClick={() => go(step + 1)}>
            {step === STEPS.length - 2 ? "Review & finish" : "Next step"} <ArrowRight size={14} />
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={buttonClass("secondary", "md")} onClick={() => go(step - 1)}>
            <ArrowLeft size={14} /> Back
          </button>
          <span className="hidden text-[11px] text-muted sm:inline">{stepHint[0]}</span>
        </div>
      )}
    </div>
  );
}
