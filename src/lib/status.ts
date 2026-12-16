export type Tone = "forest" | "sage" | "amber" | "danger" | "ok" | "muted" | "outline" | "navy";

export function confidenceLabel(confidence: number): { label: string; tone: Tone } {
  if (confidence >= 78) return { label: "High confidence", tone: "ok" };
  if (confidence >= 58) return { label: "Medium confidence", tone: "amber" };
  return { label: "Low confidence", tone: "danger" };
}

export function proposalStatusTone(status: string): Tone {
  if (status === "approved") return "ok";
  if (status === "rejected") return "danger";
  return "amber";
}

export function stockStatusTone(status: string): Tone {
  if (status === "expired") return "danger";
  if (status === "shortage") return "danger";
  if (status === "expiring") return "amber";
  if (status === "low") return "amber";
  return "ok";
}
