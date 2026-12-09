import type { Weekday } from "./types";

// FoodWise operates on hotel-local time. The demo hotel is in Dubai, so "today"
// is resolved in that timezone rather than the browser's or the server's.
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
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: HOTEL_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  return { year: get("year"), month: get("month"), day: get("day") };
}

function toISO(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Today's date (YYYY-MM-DD) in the hotel timezone. */
export function todayISO(now: Date = new Date()): string {
  const { year, month, day } = partsOf(now);
  return toISO(year, month, day);
}

/** Add (or subtract) whole days from an ISO date string. */
export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekdayOfISO(iso: string): Weekday {
  return WEEKDAYS[new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay()];
}

/** Monday-start of the week containing the given ISO date. */
export function startOfWeek(iso: string): string {
  const day = new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((day + 6) % 7));
}
