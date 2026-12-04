"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Camera,
  Check,
  CheckCircle2,
  ImageUp,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { Badge, Meter, buttonClass, cx, inputClass, labelClass } from "@/components/ui";
import { sendJson } from "@/lib/client";
import { fmtDate, fmtTime } from "@/lib/format";
import { SAFETY_CHECKS, foodCategoryMeta, requestStatusMeta, safetyMeta } from "@/lib/status";
import type { FoodCategory, Partner, RequestStatus, SurplusRecord } from "@/lib/types";

interface RequestLite {
  id: string;
  code: string;
  status: RequestStatus;
  surplusRecordId: string;
}

interface SurplusWorkspaceProps {
  dishes: Array<{ id: string; name: string; category: "Main" | "Side" | "Starter" }>;
  partners: Partner[];
  staff: string[];
  records: SurplusRecord[];
  requests: RequestLite[];
  todayLabel: string;
}

const WINDOWS = ["18:00 – 19:30", "19:30 – 21:00", "09:00 – 10:30"];
const STORAGE = ["Chilled (≤5°C)", "Hot-held until close", "Ambient (≤2h)"];

interface Analysis {
  dishId: string;
  dishName: string;
  label: string;
  confidence: number;
  note: string;
}

export function SurplusWorkspace({
  dishes,
  partners,
  staff,
  records,
  requests,
  todayLabel,
}: SurplusWorkspaceProps) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dishId, setDishId] = useState(dishes[0]?.id ?? "");
  const [category, setCategory] = useState<FoodCategory>("prepared");
  const [qty, setQty] = useState("");
  const [preparedAt, setPreparedAt] = useState("21:30");
  const [storage, setStorage] = useState(STORAGE[0]);
  const [tempChecked, setTempChecked] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [staffName, setStaffName] = useState(staff[0] ?? "");
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<SurplusRecord | null>(null);

  const sorted = [...records].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const attention = sorted.filter((record) => record.safety.status === "pending");
  const history = sorted.filter((record) => record.safety.status !== "pending");

  function pickFile(selected: File | null) {
    setError(null);
    if (!selected) return;
    if (!selected.type.startsWith("image/")) {
      setError("Choose an image file (JPG, PNG or HEIC).");
      return;
    }
    if (selected.size > 8 * 1024 * 1024) {
      setError("Keep the image under 8 MB.");
      return;
    }
    setFile(selected);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(selected));
  }

  function resetWizard() {
    setStep(1);
    setFile(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setAnalysis(null);
    setQty("");
    setTempChecked(false);
    setConfirmed(false);
    setCreated(null);
    setError(null);
    setCategory("prepared");
    setDishId(dishes[0]?.id ?? "");
  }

  async function analyze() {
    if (!file) {
      setError("Attach a photo first, or continue without analysis.");
      return;
    }
    setAnalyzing(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("image", file);
      const response = await fetch("/api/surplus/analyze", { method: "POST", body });
      const data = (await response.json()) as { proposal?: Analysis; error?: string };
      if (!response.ok || !data.proposal) {
        setError(data.error ?? "The analysis failed.");
        setAnalyzing(false);
        return;
      }
      setAnalysis(data.proposal);
      setDishId(data.proposal.dishId);
      setStep(2);
    } catch {
      setError("Network error while analysing the photo.");
    }
    setAnalyzing(false);
  }

  async function createRecord() {
    const weight = Number(qty);
    if (!Number.isFinite(weight) || weight <= 0) {
      setError("Enter the measured surplus weight in kilograms.");
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(preparedAt)) {
      setError("Enter the preparation time as HH:MM.");
      return;
    }
    if (!confirmed) {
      setError("Confirm that you checked the dish and measured quantity.");
      return;
    }
    if (!staffName) {
      setError("Select the staff member recording the surplus.");
      return;
    }

    setSubmitting(true);
    setError(null);
    const result = await sendJson("/api/surplus", {
      dishId,
      category,
      qtyKg: weight,
      preparedAt,
      storage,
      tempChecked,
      confirmedBy: staffName,
      proposal: analysis
        ? { label: analysis.label, confidence: analysis.confidence }
        : undefined,
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error ?? "Could not save the record.");
      return;
    }
    const record = (result.data as { record: SurplusRecord }).record;
    setCreated(record);
    setStep(3);
    router.refresh();
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
      <div className="rounded-2xl border border-line bg-paper p-5 shadow-card lg:sticky lg:top-24 lg:self-start">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
              Surplus detection
            </p>
            <h2 className="mt-1 font-display text-xl font-medium text-ink">Record what is left</h2>
          </div>
          <Badge tone="outline">Human-confirmed</Badge>
        </div>

        <ol className="mt-4 flex items-center gap-2 text-[10px] uppercase tracking-[0.1em] text-muted">
          <li className={cx("flex items-center gap-1.5", step >= 1 && "text-ink")}>
            <span
              className={cx(
                "grid h-5 w-5 place-items-center rounded-full border text-[9px] font-semibold",
                step >= 1 ? "border-forest-800 bg-forest-800 text-ivory" : "border-line-strong",
              )}
            >
              1
            </span>
            Photo
          </li>
          <span className="h-px flex-1 bg-line" />
          <li className={cx("flex items-center gap-1.5", step >= 2 && "text-ink")}>
            <span
              className={cx(
                "grid h-5 w-5 place-items-center rounded-full border text-[9px] font-semibold",
                step >= 2 ? "border-forest-800 bg-forest-800 text-ivory" : "border-line-strong",
              )}
            >
              2
            </span>
            Review &amp; confirm
          </li>
        </ol>

        {step === 1 ? (
          <div className="mt-4 space-y-3">
            <label
              className={cx(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center transition",
                preview ? "border-line bg-ivory/40" : "border-line-strong bg-ivory/60 hover:border-forest-600/40 hover:bg-sage-50",
              )}
            >
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
              />
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview}
                  alt="Uploaded surplus"
                  className="h-44 w-full rounded-lg object-cover"
                />
              ) : (
                <>
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-sage-100 text-forest-700">
                    <ImageUp size={18} />
                  </span>
                  <span className="text-sm font-medium text-ink">Add a photo of the remaining food</span>
                  <span className="text-[11px] text-muted">JPG, PNG or HEIC · up to 8 MB</span>
                </>
              )}
            </label>
            {file ? (
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                <span className="truncate">{file.name}</span>
                <label className="cursor-pointer font-medium text-forest-700 hover:underline">
                  Replace
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <button
                className={buttonClass("primary", "md")}
                onClick={analyze}
                disabled={!file || analyzing}
              >
                <Camera size={14} />
                {analyzing ? "Analysing…" : "Analyse photo"}
              </button>
              <button
                className={buttonClass("secondary", "md")}
                onClick={() => {
                  setAnalysis(null);
                  setStep(2);
                }}
              >
                Continue without a photo
              </button>
            </div>

            <p className="text-[11px] leading-relaxed text-muted">
              Demo vision: identification is simulated deterministically. FoodWise never estimates weight
              from a photo — you enter the measured quantity.
            </p>
            {error ? (
              <p className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="mt-4 space-y-4">
            {analysis ? (
              <div className="rounded-xl border border-forest-700/20 bg-sage-50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Possible identification
                  </p>
                  <Badge tone="sage">{analysis.confidence}% confidence</Badge>
                </div>
                <p className="mt-1 text-sm font-medium text-ink">{analysis.dishName}</p>
                <p className="text-[11px] text-ink-soft">{analysis.label}</p>
                <Meter value={analysis.confidence} className="mt-2" />
                <p className="mt-2 text-[10px] leading-relaxed text-muted">{analysis.note}</p>
              </div>
            ) : (
              <p className="rounded-xl border border-line bg-ivory/60 px-3 py-2 text-[11px] text-muted">
                Manual entry — no image analysis. Confirm the dish and weight yourself.
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className={labelClass} htmlFor="surplus-dish">
                  Dish
                </label>
                <select
                  id="surplus-dish"
                  value={dishId}
                  onChange={(event) => setDishId(event.target.value)}
                  className={inputClass}
                >
                  {dishes.map((dish) => (
                    <option key={dish.id} value={dish.id}>
                      {dish.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="surplus-qty">
                  Measured weight (kg)
                </label>
                <input
                  id="surplus-qty"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={qty}
                  onChange={(event) => setQty(event.target.value)}
                  placeholder="e.g. 12.5"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="surplus-category">
                  Category
                </label>
                <select
                  id="surplus-category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value as FoodCategory)}
                  className={inputClass}
                >
                  {Object.entries(foodCategoryMeta).map(([value, meta]) => (
                    <option key={value} value={value}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="surplus-time">
                  Preparation time
                </label>
                <input
                  id="surplus-time"
                  type="time"
                  value={preparedAt}
                  onChange={(event) => setPreparedAt(event.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="surplus-storage">
                  Storage
                </label>
                <select
                  id="surplus-storage"
                  value={storage}
                  onChange={(event) => setStorage(event.target.value)}
                  className={inputClass}
                >
                  {STORAGE.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className={labelClass} htmlFor="surplus-staff">
                  Recorded by
                </label>
                <select
                  id="surplus-staff"
                  value={staffName}
                  onChange={(event) => setStaffName(event.target.value)}
                  className={inputClass}
                >
                  {staff.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="rounded-lg border border-line bg-ivory/60 px-3 py-2 text-[11px] leading-relaxed text-muted">
              {foodCategoryMeta[category].description}
            </p>

            <label className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-soft">
              <input
                type="checkbox"
                checked={tempChecked}
                onChange={(event) => setTempChecked(event.target.checked)}
                className="mt-0.5 accent-[#1e5140]"
              />
              Hot/cold holding temperature was checked against the log.
            </label>
            <label className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-soft">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="mt-0.5 accent-[#1e5140]"
              />
              I confirmed the dish and measured the quantity myself.
            </label>

            <div className="rounded-lg border border-amber-warn/20 bg-amber-soft px-3 py-2 text-[11px] leading-relaxed text-amber-warn">
              <span className="font-medium">Safety gate.</span> The record is saved as{" "}
              <em>awaiting verification</em>. AI never certifies food safety — a qualified person must
              verify before any redistribution.
            </div>

            {error ? (
              <p className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger">
                {error}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <button className={buttonClass("primary", "md")} onClick={createRecord} disabled={submitting}>
                <Upload size={14} /> {submitting ? "Saving…" : "Create surplus record"}
              </button>
              <button
                className={buttonClass("ghost", "md")}
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
              >
                Back
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 && created ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-[#c7d9ca] bg-[#e7efe6] p-4">
              <div className="flex items-center gap-2 text-[#2e6a4e]">
                <CheckCircle2 size={18} />
                <p className="text-sm font-semibold">Surplus recorded</p>
              </div>
              <p className="mt-1 text-sm text-ink">
                {created.qtyKg.toFixed(1)} kg {created.dishName.toLowerCase()} · {todayLabel}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
                {created.id} is listed under <strong>Needs attention</strong>. A qualified person must sign
                the safety checklist before FoodWise can prepare a redistribution request.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={`#record-${created.id}`} className={buttonClass("primary", "md")}>
                <ShieldCheck size={14} /> Verify this record
              </a>
              <button className={buttonClass("secondary", "md")} onClick={resetWizard}>
                Record another
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="space-y-5">
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                Needs attention
              </p>
              <h2 className="mt-0.5 font-display text-xl font-medium text-ink">
                Awaiting human safety sign-off
              </h2>
            </div>
            <Badge tone={attention.length > 0 ? "amber" : "sage"}>{attention.length}</Badge>
          </div>
          <div className="space-y-3">
            {attention.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-ivory/50 p-5 text-xs text-muted">
                Nothing pending. Every recorded surplus has a human decision.
              </div>
            ) : (
              attention.map((record) => (
                <RecordCard
                  key={record.id}
                  record={record}
                  partners={partners}
                  staff={staff}
                  requests={requests}
                  dishCategory={
                    dishes.find((dish) => dish.id === record.dishId)?.category ?? "Main"
                  }
                />
              ))
            )}
          </div>
        </section>

        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                Recorded surplus
              </p>
              <h2 className="mt-0.5 font-display text-xl font-medium text-ink">
                History and coordination
              </h2>
            </div>
            <Link href="/app/redistribution" className="text-[11px] font-medium text-forest-700 hover:underline">
              Redistribution →
            </Link>
          </div>
          <div className="space-y-3">
            {history.map((record) => (
              <RecordCard
                key={record.id}
                record={record}
                partners={partners}
                staff={staff}
                requests={requests}
                dishCategory={dishes.find((dish) => dish.id === record.dishId)?.category ?? "Main"}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function RecordCard({
  record,
  partners,
  staff,
  requests,
  dishCategory,
}: {
  record: SurplusRecord;
  partners: Partner[];
  staff: string[];
  requests: RequestLite[];
  dishCategory: "Main" | "Side" | "Starter";
}) {
  const router = useRouter();
  const request = requests
    .filter((item) => item.surplusRecordId === record.id)
    .sort((a, b) => b.code.localeCompare(a.code))[0];
  const activeRequest = request && !["declined", "cancelled"].includes(request.status) ? request : undefined;

  const [panel, setPanel] = useState<"verify" | "request" | null>(null);
  const [checks, setChecks] = useState<string[]>([]);
  const [verifier, setVerifier] = useState(staff[0] ?? "");
  const [note, setNote] = useState("");
  const compatible = partners.filter((partner) => partner.accepts.includes(dishCategory));
  const [partnerId, setPartnerId] = useState(compatible[0]?.id ?? "");
  const [windowLabel, setWindowLabel] = useState(WINDOWS[1]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pending = record.safety.status === "pending";
  const verified = record.safety.status === "verified";
  const canRequest =
    verified && !activeRequest && foodCategoryMeta[record.category].eligible;

  async function verify() {
    setBusy(true);
    setError(null);
    const result = await sendJson("/api/surplus/verify", {
      id: record.id,
      verifier,
      checks,
      note,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Could not verify the record.");
      return;
    }
    setPanel(null);
    router.refresh();
  }

  async function prepareRequest() {
    setBusy(true);
    setError(null);
    const result = await sendJson("/api/requests", {
      recordId: record.id,
      partnerId,
      window: windowLabel,
      note,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Could not create the request.");
      return;
    }
    setPanel(null);
    router.refresh();
  }

  return (
    <article
      id={`record-${record.id}`}
      className="scroll-mt-24 rounded-xl border border-line bg-paper p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">
              {record.qtyKg.toFixed(1)} kg {record.dishName.toLowerCase()}
            </h3>
            <Badge tone="outline">{foodCategoryMeta[record.category].label}</Badge>
            {record.classification.simulated && record.classification.confidence > 0 ? (
              <Badge tone="sage">Vision {record.classification.confidence}% · demo</Badge>
            ) : null}
          </div>
          <p className="mt-1 text-[11px] text-muted">
            {fmtDate(record.createdAt.slice(0, 10))} · {fmtTime(record.createdAt)} · recorded by{" "}
            {record.confirmedBy} · prepared {record.preparedAt}
          </p>
          <p className="text-[11px] text-muted">
            {record.storage} · temp {record.tempChecked ? "checked" : "not checked"} · {record.id}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <Badge tone={safetyMeta[record.safety.status].tone}>
            {safetyMeta[record.safety.status].label}
          </Badge>
          {request ? (
            <Badge tone={requestStatusMeta[request.status].tone}>
              {request.code} · {requestStatusMeta[request.status].short}
            </Badge>
          ) : null}
        </div>
      </div>

      {record.safety.status === "verified" && record.safety.verifiedBy ? (
        <p className="mt-2 text-[11px] text-ink-soft">
          Verified by {record.safety.verifiedBy}
          {record.safety.checks ? ` · ${record.safety.checks.length} checks signed` : ""}
        </p>
      ) : null}

      {record.category === "plate" ? (
        <p className="mt-2 rounded-lg border border-line bg-ivory/60 px-3 py-2 text-[11px] text-muted">
          Plate waste is never eligible for redistribution. Dispose or compost under your waste procedure.
        </p>
      ) : null}

      {activeRequest ? (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-line bg-ivory/60 px-3 py-2 text-[11px] text-ink-soft">
          <span>
            {requestStatusMeta[activeRequest.status].label}. Nothing else is needed here.
          </span>
          <Link href="/app/redistribution" className="font-medium text-forest-700 hover:underline">
            View request
          </Link>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        {pending ? (
          <button
            className={buttonClass("primary", "sm")}
            onClick={() => setPanel(panel === "verify" ? null : "verify")}
          >
            <ShieldCheck size={13} /> Verify food safety
          </button>
        ) : null}
        {canRequest ? (
          <button
            className={buttonClass(verified ? "primary" : "secondary", "sm")}
            onClick={() => setPanel(panel === "request" ? null : "request")}
          >
            <Upload size={13} />
            {request ? "Prepare another request" : "Prepare redistribution request"}
          </button>
        ) : null}
        {record.safety.status === "verified" && !canRequest && !activeRequest ? (
          <span className="text-[11px] text-muted">No further action for this category.</span>
        ) : null}
      </div>

      {panel === "verify" ? (
        <div className="mt-3 rounded-xl border border-line bg-ivory/60 p-3.5">
          <p className="text-[11px] font-medium text-ink">Human safety verification</p>
          <p className="mt-0.5 text-[10px] leading-relaxed text-muted">
            FoodWise cannot certify safety. Sign only if all checks are true.
          </p>
          <div className="mt-2 space-y-1.5">
            {SAFETY_CHECKS.map((check) => (
              <label key={check} className="flex items-start gap-2 text-[11px] text-ink-soft">
                <input
                  type="checkbox"
                  checked={checks.includes(check)}
                  onChange={(event) =>
                    setChecks((current) =>
                      event.target.checked
                        ? [...current, check]
                        : current.filter((item) => item !== check),
                    )
                  }
                  className="mt-0.5 accent-[#1e5140]"
                />
                {check}
              </label>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              className={buttonClass("ghost", "sm")}
              onClick={() => setChecks(checks.length === SAFETY_CHECKS.length ? [] : [...SAFETY_CHECKS])}
            >
              {checks.length === SAFETY_CHECKS.length ? <X size={12} /> : <Check size={12} />}
              {checks.length === SAFETY_CHECKS.length ? "Clear" : "Select all"}
            </button>
            <select
              value={verifier}
              onChange={(event) => setVerifier(event.target.value)}
              className={cx(inputClass, "h-8 w-auto py-0 text-xs")}
              aria-label="Verified by"
            >
              {staff.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Optional note"
              className={cx(inputClass, "h-8 max-w-[180px] py-0 text-xs")}
            />
          </div>
          {error ? <p className="mt-2 text-[11px] text-danger">{error}</p> : null}
          <div className="mt-2 flex gap-2">
            <button
              className={buttonClass("primary", "sm")}
              disabled={busy || checks.length < SAFETY_CHECKS.length}
              onClick={verify}
            >
              {busy ? "Signing…" : "Sign verification"}
            </button>
            <button className={buttonClass("ghost", "sm")} onClick={() => setPanel(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {panel === "request" ? (
        <div className="mt-3 rounded-xl border border-line bg-ivory/60 p-3.5">
          <p className="text-[11px] font-medium text-ink">Prepare redistribution request</p>
          <p className="mt-0.5 text-[10px] leading-relaxed text-muted">
            A manager still has to approve it before it reaches the partner.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[10px] uppercase tracking-[0.1em] text-muted">
                Demo partner
              </label>
              <select
                value={partnerId}
                onChange={(event) => setPartnerId(event.target.value)}
                className={cx(inputClass, "h-9 py-0 text-xs")}
              >
                {compatible.map((partner) => (
                  <option key={partner.id} value={partner.id}>
                    {partner.name} · {partner.area}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] uppercase tracking-[0.1em] text-muted">
                Collection window
              </label>
              <select
                value={windowLabel}
                onChange={(event) => setWindowLabel(event.target.value)}
                className={cx(inputClass, "h-9 py-0 text-xs")}
              >
                {WINDOWS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Optional note for the partner"
                className={cx(inputClass, "h-9 py-0 text-xs")}
              />
            </div>
          </div>
          {compatible.length === 0 ? (
            <p className="mt-2 text-[11px] text-danger">
              No demo partner accepts this dish category right now.
            </p>
          ) : null}
          {error ? <p className="mt-2 text-[11px] text-danger">{error}</p> : null}
          <div className="mt-2 flex gap-2">
            <button
              className={buttonClass("primary", "sm")}
              disabled={busy || compatible.length === 0}
              onClick={prepareRequest}
            >
              {busy ? "Preparing…" : "Create request for approval"}
            </button>
            <button className={buttonClass("ghost", "sm")} onClick={() => setPanel(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}
