import type { FoodCategory, RequestStatus, SafetyStatus } from "./types";

export type Tone = "forest" | "sage" | "amber" | "danger" | "ok" | "muted" | "outline";

export const requestStatusMeta: Record<
  RequestStatus,
  { label: string; short: string; tone: Tone; step: number }
> = {
  awaiting_approval: {
    label: "Awaiting manager approval",
    short: "Awaiting approval",
    tone: "amber",
    step: 1,
  },
  awaiting_partner: {
    label: "Awaiting partner confirmation",
    short: "Awaiting partner",
    tone: "sage",
    step: 2,
  },
  collection_scheduled: {
    label: "Collection scheduled",
    short: "Scheduled",
    tone: "forest",
    step: 3,
  },
  collected: {
    label: "Collected",
    short: "Collected",
    tone: "forest",
    step: 4,
  },
  completed: {
    label: "Completed",
    short: "Completed",
    tone: "ok",
    step: 5,
  },
  declined: {
    label: "Declined by partner",
    short: "Declined",
    tone: "danger",
    step: 0,
  },
  cancelled: {
    label: "Cancelled",
    short: "Cancelled",
    tone: "muted",
    step: 0,
  },
};

export const safetyMeta: Record<SafetyStatus, { label: string; tone: Tone }> = {
  pending: { label: "Safety verification pending", tone: "amber" },
  verified: { label: "Safety verified by staff", tone: "ok" },
  rejected: { label: "Not eligible for redistribution", tone: "danger" },
};

export const foodCategoryMeta: Record<
  FoodCategory,
  { label: string; description: string; eligible: boolean }
> = {
  untouched: {
    label: "Untouched, unserved",
    description: "Never placed on the buffet or returned unopened.",
    eligible: true,
  },
  prepared: {
    label: "Prepared surplus",
    description: "Cooked or plated food that needs a safety assessment.",
    eligible: true,
  },
  plate: {
    label: "Plate waste",
    description: "Served and returned — never redistributable.",
    eligible: false,
  },
};

export const requestSteps = [
  "Requested",
  "Manager approved",
  "Partner confirmed",
  "Collected",
  "Completed",
];

export const SAFETY_CHECKS = [
  "Temperature log checked",
  "Storage conditions compliant",
  "Handling followed HACCP steps",
  "Quantity measured on site",
];
