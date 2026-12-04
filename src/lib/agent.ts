import type { DB } from "./types";
import { fmtDate, fmtKg } from "./format";
import { detectWastePatterns } from "./memory";
import { impactSummary } from "./impact";
import { latestDecision, tonightForecasts, tonightService } from "./plans";
import { confidenceLabel } from "./forecast";
import { requestStatusMeta } from "./status";

export interface AgentTraceItem {
  tool: string;
  detail: string;
}

export interface AgentAction {
  label: string;
  href: string;
}

export interface AgentAnswer {
  kind: string;
  answer: string[];
  confidence?: number;
  trace: AgentTraceItem[];
  actions: AgentAction[];
}

const DISH_KEYWORDS: Array<[RegExp, string]> = [
  [/rice|saffron/, "saffron-rice"],
  [/veg|roast/, "roasted-vegetables"],
  [/chicken/, "grilled-chicken"],
  [/biryani|lamb/, "lamb-biryani"],
  [/pasta|primavera/, "pasta-primavera"],
  [/mezze|hummus|starter/, "mezze-platter"],
];

export function askAgent(db: DB, rawQuestion: string): AgentAnswer {
  const question = rawQuestion.toLowerCase().trim();
  const service = tonightService(db);
  const forecasts = tonightForecasts(db);
  const patterns = detectWastePatterns(db, service.weekday);

  const matchedDishId = DISH_KEYWORDS.find(([re]) => re.test(question))?.[1];
  const wantsQuantity = /how much|prepare|portion|servings|make|need|quantity/.test(question);
  const wantsSurplus = /surplus|leftover|remaining|left over|discard|photo|record/.test(question);
  const wantsMemory = /pattern|repeat|recurring|memory|friday|thursday|keep|again/.test(question);
  const wantsImpact = /saved|savings|cost|money|impact|score|avoid|report/.test(question);
  const wantsPartner = /partner|request|portal|redistribut|collect|pickup/.test(question);

  if (matchedDishId && wantsQuantity) {
    const forecast = forecasts.find((f) => f.dishId === matchedDishId)!;
    const decision = latestDecision(db, forecast.dishId);
    const pattern = patterns.find((p) => p.dishId === forecast.dishId);

    const answer: string[] = [];
    if (decision?.action === "approved") {
      answer.push(
        `Your approved plan for tonight already sets ${forecast.dishName.toLowerCase()} at ${
          decision.portions
        } portions. That is ${forecast.habit - (decision.portions ?? forecast.recommended)} portions lower than the current kitchen habit.`,
      );
    } else {
      answer.push(
        `For tonight's dinner (${service.expectedGuests} guests), I recommend preparing about ${forecast.recommended} portions of ${forecast.dishName.toLowerCase()}.`,
      );
    }
    answer.push(
      `${forecast.reasons.join(" ")} My confidence is ${forecast.confidence}% (${confidenceLabel(
        forecast.confidence,
      ).toLowerCase()}), based on ${forecast.sampleSize} comparable services.`,
    );
    if (pattern) {
      answer.push(
        `Waste Memory adds context: ${pattern.dishName.toLowerCase()} has generated surplus on ${pattern.streak} consecutive ${pattern.weekday} services (${fmtKg(
          pattern.totalKg,
        )} in total).`,
      );
    }
    answer.push(
      "I have not changed any kitchen records. Review the reasoning and approve the plan if you agree.",
    );

    return {
      kind: "forecast",
      answer,
      confidence: forecast.confidence,
      trace: [
        { tool: "get_business_data", detail: `${db.business.name} · ${db.business.location} (demo)` },
        {
          tool: "get_reservations",
          detail: `${service.expectedGuests} guests · ${service.weekday} dinner`,
        },
        {
          tool: "get_historical_consumption",
          detail: `${forecast.sampleSize} comparable services · ${forecast.sameWeekdayCount} on ${service.weekday}`,
        },
        {
          tool: "predict_food_demand",
          detail: `${forecast.predicted} portions expected consumption`,
        },
        {
          tool: "calculate_preparation_quantity",
          detail: `${forecast.recommended} portions · 6% buffer applied`,
        },
      ],
      actions: [
        { label: "Review tonight's plan", href: "/app/predict" },
        { label: "Open the kitchen simulator", href: "/app/predict#simulator" },
      ],
    };
  }

  if (wantsSurplus) {
    const records = [...db.surplusRecords].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const record = records[0];
    if (!record) {
      return {
        kind: "surplus",
        answer: ["There are no surplus records yet. Staff can add one from the surplus detection screen."],
        trace: [{ tool: "get_surplus_records", detail: "0 records" }],
        actions: [{ label: "Record surplus", href: "/app/surplus" }],
      };
    }

    const request = db.requests.find((r) => r.id === record.requestId);
    const dateLabel = fmtDate(record.createdAt.slice(0, 10));
    const answer: string[] = [];
    const trace: AgentTraceItem[] = [
      { tool: "get_surplus_records", detail: `${db.surplusRecords.length} records · latest ${fmtKg(record.qtyKg)} ${record.dishName}` },
    ];

    if (record.category === "plate") {
      answer.push(
        `The latest record is ${fmtKg(record.qtyKg)} of ${record.dishName.toLowerCase()} from ${dateLabel}, logged as plate waste. Plate waste can never be redistributed; it should be composted or disposed of under your waste procedure.`,
      );
      trace.push({
        tool: "evaluate_surplus_eligibility",
        detail: "Blocked · plate waste is never eligible",
      });
    } else if (record.safety.status === "pending") {
      answer.push(
        `The latest record is ${fmtKg(record.qtyKg)} of ${record.dishName.toLowerCase()} from ${dateLabel}. A human safety verification is still missing, so I cannot prepare a redistribution request.`,
      );
      answer.push(
        "Required before any coordination: temperature log checked, storage conditions confirmed, HACCP handling steps reviewed, and a qualified person's sign-off. FoodWise never certifies food safety from an image.",
      );
      trace.push({
        tool: "evaluate_surplus_eligibility",
        detail: "Blocked · safety verification pending",
      });
    } else if (request) {
      answer.push(
        `${fmtKg(record.qtyKg)} of ${record.dishName.toLowerCase()} was verified safe and is tied to request ${request.code} (${requestStatusMeta[request.status].label.toLowerCase()}).`,
      );
      trace.push({
        tool: "update_request_status",
        detail: `${request.code} · ${requestStatusMeta[request.status].label}`,
      });
    } else {
      answer.push(
        `${fmtKg(record.qtyKg)} of ${record.dishName.toLowerCase()} from ${dateLabel} passed human safety verification. It is eligible for redistribution and no request has been prepared yet.`,
      );
      answer.push(
        "I can prepare a draft collection request for an approved demo partner. You approve the request before anything is sent, and the partner confirms collection.",
      );
      trace.push({
        tool: "evaluate_surplus_eligibility",
        detail: "Eligible · safety verified",
      });
    }

    return {
      kind: "surplus",
      answer,
      confidence: 90,
      trace,
      actions: [
        { label: "Open surplus records", href: "/app/surplus" },
        { label: "View redistribution", href: "/app/redistribution" },
      ],
    };
  }

  if (wantsPartner) {
    const counts = db.requests.reduce<Record<string, number>>((acc, request) => {
      acc[request.status] = (acc[request.status] ?? 0) + 1;
      return acc;
    }, {});
    const summary = Object.entries(counts)
      .map(([status, count]) => `${count} ${requestStatusMeta[status as keyof typeof requestStatusMeta].short.toLowerCase()}`)
      .join(" · ");

    return {
      kind: "coordination",
      answer: [
        `There are ${db.requests.length} redistribution requests in the demo: ${summary || "none yet"}.`,
        "The workflow is shared between the hotel dashboard and the partner portal: I prepare a request from verified surplus, the manager approves it, the partner accepts and confirms collection, and the outcome returns to the dashboard as a completed record.",
      ],
      confidence: 95,
      trace: [
        { tool: "get_surplus_records", detail: `${db.surplusRecords.length} surplus records` },
        { tool: "update_request_status", detail: `${db.requests.length} requests tracked` },
      ],
      actions: [
        { label: "Open redistribution", href: "/app/redistribution" },
        { label: "Switch to partner portal", href: "/partner" },
      ],
    };
  }

  if (wantsMemory) {
    const top = patterns[0];
    if (!top) {
      return {
        kind: "memory",
        answer: ["No repeating surplus pattern is strong enough yet. I need at least three similar services before I call something a pattern."],
        trace: [{ tool: "get_historical_consumption", detail: "No pattern with 3+ repeating services" }],
        actions: [{ label: "Open Waste Memory", href: "/app/memory" }],
      };
    }
    return {
      kind: "memory",
      answer: [
        `${top.dishName} has generated surplus on ${top.streak} consecutive ${top.weekday} dinner services — ${fmtKg(
          top.totalKg,
        )} recorded across ${top.evidence.map((e) => fmtDate(e.date)).join(", ")}.`,
        top.isTonight
          ? `Tonight is another ${top.weekday}, so the pattern is due to repeat unless preparation changes.`
          : `The next ${top.weekday} service is the one to watch.`,
        patterns[1]
          ? `Second pattern: ${patterns[1].dishName.toLowerCase()} on ${patterns[1].streak} consecutive ${patterns[1].weekday} services (${fmtKg(
              patterns[1].totalKg,
            )}).`
          : "No other dish repeats strongly enough to call a pattern.",
      ],
      confidence: top.confidence,
      trace: [
        { tool: "get_historical_consumption", detail: `${db.services.filter((s) => s.status === "completed").length} services scanned` },
        { tool: "detect_waste_patterns", detail: `${patterns.length} repeating patterns found` },
        { tool: "calculate_food_savings", detail: `${fmtKg(top.totalKg)} surplus in the top pattern` },
      ],
      actions: [{ label: "Open Waste Memory", href: "/app/memory" }],
    };
  }

  if (wantsImpact) {
    const impact = impactSummary(db);
    return {
      kind: "impact",
      answer: [
        `Preparation accuracy is ${Math.round(impact.prepAccuracy * 100)}% across ${impact.servicesUsed} recorded services, and ${impact.surplusKg.toFixed(1)} kg of surplus has been documented.`,
        `${impact.completedRequests} of ${impact.closedRequests} closed redistribution requests were completed, moving ${impact.redistributedKg.toFixed(1)} kg to demo partners.`,
        impact.approved.count > 0
          ? `Tonight's approved plan avoids an estimated ${impact.approved.avoidedKg.toFixed(1)} kg and AED ${Math.round(
              impact.approved.avoidedCost,
            ).toLocaleString("en-US")} versus current habits. Those are estimates, not measured results.`
          : "Once you approve preparation changes, I can estimate the avoided cost against your current habits. I will label it as an estimate.",
      ],
      confidence: 92,
      trace: [
        { tool: "calculate_food_savings", detail: `${impact.surplusKg} kg surplus · ${impact.redistributedKg} kg redistributed` },
        { tool: "generate_weekly_report", detail: `Impact score ${impact.score}/100` },
      ],
      actions: [{ label: "Open analytics & impact", href: "/app/analytics" }],
    };
  }

  return {
    kind: "helper",
    answer: [
      `I'm the FoodWise agent for ${db.business.name}. Tonight's dinner expects ${service.expectedGuests} guests.`,
      "Ask me things like: how much rice should we prepare tonight, what should we do with yesterday's vegetable surplus, which dishes keep producing waste, or how much have we saved?",
      "I propose and explain; people approve. I never certify food safety and never send a redistribution request without a manager's approval.",
    ],
    trace: [
      { tool: "get_business_data", detail: `${db.business.name} · ${service.expectedGuests} guests tonight` },
    ],
    actions: [{ label: "Open the dashboard", href: "/app" }],
  };
}
