import type { DB } from "./types";
import { fmtDate, fmtKg } from "./format";
import { detectWastePatterns } from "./memory";
import { tonightForecasts, tonightService, approvedPlanTotals } from "./plans";
import { summarizeForecasts } from "./forecast";

export interface BriefingRisk {
  dishId: string;
  dishName: string;
  habit: number;
  recommended: number;
  avoidedKg: number;
  avoidedCost: number;
}

export interface Briefing {
  greeting: string;
  guests: number;
  mealLabel: string;
  paragraphs: string[];
  risks: BriefingRisk[];
  memoryNote?: string;
  actionNote?: string;
  totals: {
    recommended: number;
    habit: number;
    avoidedKg: number;
    avoidedCost: number;
  };
  approved: { count: number; total: number };
}

export function buildBriefing(db: DB): Briefing {
  const service = tonightService(db);
  const forecasts = tonightForecasts(db);
  const totals = summarizeForecasts(forecasts);
  const patterns = detectWastePatterns(db, service.weekday);

  const risks = [...forecasts]
    .filter((f) => f.gapPortions > 0)
    .sort((a, b) => b.avoidedCost - a.avoidedCost)
    .slice(0, 2)
    .map((f) => ({
      dishId: f.dishId,
      dishName: f.dishName,
      habit: f.habit,
      recommended: f.recommended,
      avoidedKg: f.avoidedKg,
      avoidedCost: f.avoidedCost,
    }));

  const topPattern = patterns[0];
  const pendingRecord = [...db.surplusRecords]
    .filter((record) => record.safety.status === "pending")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  const plan = approvedPlanTotals(db);

  const paragraphs: string[] = [];
  paragraphs.push(
    `Tonight's buffet dinner expects ${service.expectedGuests} guests. Across six dishes, comparable services point to about ${totals.portions} recommended portions instead of the ${totals.habitPortions} your current habits would prepare.`,
  );
  if (risks.length > 0) {
    const riskText = risks
      .map((risk) => `${risk.dishName.toLowerCase()} (${risk.habit} → ${risk.recommended} portions)`)
      .join(" and ");
    paragraphs.push(
      `The largest overproduction risks are ${riskText}. Trimming these two dishes alone avoids roughly ${fmtKg(
        risks.reduce((sum, risk) => sum + risk.avoidedKg, 0),
      )} of likely surplus.`,
    );
  }
  if (topPattern) {
    paragraphs.push(
      `Waste Memory flags ${topPattern.dishName.toLowerCase()}: ${topPattern.streak} consecutive ${topPattern.weekday} services generated surplus${
        topPattern.isTonight ? " — and tonight is another Friday service" : ""
      }.`,
    );
  }
  if (pendingRecord) {
    paragraphs.push(
      `${fmtKg(pendingRecord.qtyKg)} of ${pendingRecord.dishName.toLowerCase()} from ${fmtDate(
        pendingRecord.createdAt.slice(0, 10),
      )} is recorded but still awaiting human safety verification.`,
    );
  }
  if (plan.count > 0) {
    paragraphs.push(
      `You have approved ${plan.count} of ${plan.total} preparation changes for tonight. The agent has not altered any kitchen records beyond those approvals.`,
    );
  } else {
    paragraphs.push(
      "Every change waits for your approval. The agent proposes; the kitchen manager decides.",
    );
  }

  return {
    greeting: `Good evening, ${db.business.manager.split(" ")[0]}.`,
    guests: service.expectedGuests,
    mealLabel: `${service.weekday} ${service.serviceType.toLowerCase()}`,
    paragraphs,
    risks,
    memoryNote: topPattern
      ? `${topPattern.dishName} · ${topPattern.streak} consecutive ${topPattern.weekday} services · ${fmtKg(
          topPattern.totalKg,
        )} recorded`
      : undefined,
    actionNote: pendingRecord
      ? `Surplus awaiting safety verification · ${fmtKg(pendingRecord.qtyKg)} ${pendingRecord.dishName.toLowerCase()}`
      : undefined,
    totals: {
      recommended: totals.portions,
      habit: totals.habitPortions,
      avoidedKg: totals.avoidedKg,
      avoidedCost: totals.avoidedCost,
    },
    approved: { count: plan.count, total: plan.total },
  };
}
