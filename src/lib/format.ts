import { DEMO_TODAY, fmtDate, weekdayName } from "./dates";

function parse(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

export function weekdayOf(date: string): string {
  return weekdayName(date);
}

export function weekdayShort(date: string): string {
  return weekdayName(date).slice(0, 3);
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function fmtAed(value: number, digits = 0): string {
  return `AED ${value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
}

export function fmtNum(value: number, digits = 0): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function fmtKg(value: number): string {
  return `${value.toFixed(1)} kg`;
}

export function fmtPct(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`;
}

export function fmtQty(value: number, unit: string): string {
  const digits = unit === "pcs" || unit === "loaf" || unit === "bunch" ? 0 : 1;
  return `${fmtNum(value, digits)} ${unit}`;
}

export function relativeToToday(date: string): string {
  if (date === DEMO_TODAY) return "today";
  if (date === "2026-12-03") return "yesterday";
  return fmtDate(date);
}

export { fmtDate };
