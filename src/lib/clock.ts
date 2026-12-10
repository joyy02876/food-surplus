import type { Weekday } from "./types";

// All "today" resolution flows through here so the demo stays in sync with the
// real calendar instead of a hardcoded date. Dates are resolved in hotel-local
// time (Asia/Dubai), not the server's UTC clock.
export const HOTEL_TIMEZONE = "Asia/Dubai";

const WEEKDAYS: Weekday[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function partsOf(date: Date): { year: number; month: number; day: number } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: HOTEL_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function toISO(year: number, month: number, day: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Today's date (YYYY-MM-DD) in hotel-local time. */
export function todayISO(now: Date = new Date()): string {
  const { year, month, day } = partsOf(now);
  return toISO(year, month, day);
}

/** Add (or subtract) whole days to a YYYY-MM-DD date, timezone-safe. */
export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Weekday name for a YYYY-MM-DD date. */
export function weekdayOfISO(iso: string): Weekday {
  return WEEKDAYS[new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay()];
}

/** Monday of the week containing the given date. */
export function startOfWeek(iso: string): string {
  const day = new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay();
  return addDays(iso, -((day + 6) % 7));
}
