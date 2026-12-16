import { fmtDate } from "./dates";
import type { ProcurementItem, Proposal, ProposalChange, ProposalKind, ProposalStatus } from "./types";

export interface ProposalView {
  id: string;
  kind: ProposalKind;
  kindLabel: string;
  title: string;
  summary: string;
  why: string;
  status: ProposalStatus;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  originalCost: number | null;
  optimizedCost: number | null;
  savings: number | null;
  date: string | null;
  mealType: string | null;
  guests: number | null;
  budget: number | null;
  meetsBudget: boolean | null;
  remainingOver: number | null;
  notes: string[];
  changes: ProposalChange[];
  procurement: { horizonDays: number; total: number; items: ProcurementItem[] } | null;
  operationalImpact: string;
}

const KIND_LABEL: Record<ProposalKind, string> = {
  budget_optimization: "Budget optimization",
  production_adjustment: "Production adjustment",
  procurement: "Procurement list",
  menu_change: "Menu change",
};

export function toProposalView(proposal: Proposal): ProposalView {
  let payload: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(proposal.payload) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) payload = parsed as Record<string, unknown>;
  } catch {
    payload = {};
  }
  const changes = Array.isArray(payload.changes) ? (payload.changes as ProposalChange[]) : [];
  const items = Array.isArray(payload.items) ? (payload.items as ProcurementItem[]) : null;
  const date = typeof payload.date === "string" ? payload.date : null;
  const mealType = typeof payload.mealType === "string" ? payload.mealType : null;
  const guests = typeof payload.guests === "number" ? payload.guests : null;
  const budget = typeof payload.budget === "number" ? payload.budget : null;
  const meetsBudget = typeof payload.meetsBudget === "boolean" ? payload.meetsBudget : null;
  const remainingOver = typeof payload.remainingOver === "number" ? payload.remainingOver : null;
  const notes = Array.isArray(payload.notes) ? (payload.notes as string[]) : [];
  const horizonDays = typeof payload.horizonDays === "number" ? payload.horizonDays : 1;
  const total = typeof payload.total === "number" ? payload.total : proposal.optimized_cost ?? 0;

  const fromTotal = changes.reduce((sum, c) => sum + c.fromPortions, 0);
  const toTotal = changes.reduce((sum, c) => sum + c.toPortions, 0);
  let operationalImpact = "";
  if (proposal.kind === "procurement") {
    const supplierCount = new Set((items ?? []).map((item) => item.supplier)).size;
    operationalImpact = `Records a manual procurement list for ${items?.length ?? 0} ingredient${(items?.length ?? 0) === 1 ? "" : "s"} across ${supplierCount} supplier${supplierCount === 1 ? "" : "s"} (${horizonDays}-day horizon). No supplier order, payment or stock change happens automatically.`;
  } else if (proposal.kind === "budget_optimization") {
    operationalImpact = `Changes ${changes.length} dish${changes.length === 1 ? "" : "es"} in the saved ${mealType ?? ""} plan for ${date ? fmtDate(date) : "the service"}${guests ? ` (${guests} guests)` : ""} — total portions ${fromTotal} → ${toTotal}. Every dish stays at or above its minimum service floor.`;
  } else {
    operationalImpact = `Changes ${changes.length} dish${changes.length === 1 ? "" : "es"} in the saved ${mealType ?? ""} plan for ${date ? fmtDate(date) : "the service"} — total portions ${fromTotal} → ${toTotal}.`;
  }

  return {
    id: proposal.id,
    kind: proposal.kind,
    kindLabel: KIND_LABEL[proposal.kind] ?? proposal.kind,
    title: proposal.title,
    summary: proposal.summary,
    why: proposal.why,
    status: proposal.status,
    createdAt: proposal.created_at,
    decidedAt: proposal.decided_at,
    decidedBy: proposal.decided_by,
    decisionNote: proposal.decision_note,
    originalCost: proposal.original_cost,
    optimizedCost: proposal.optimized_cost,
    savings: proposal.savings,
    date,
    mealType,
    guests,
    budget,
    meetsBudget,
    remainingOver,
    notes,
    changes,
    procurement: proposal.kind === "procurement" ? { horizonDays, total, items: items ?? [] } : null,
    operationalImpact,
  };
}
