import type { Weekday } from "./types";
import { addDays, todayISO } from "./clock";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAYS: Weekday[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function parse(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

export function weekdayOf(date: string): Weekday {
  return WEEKDAYS[parse(date).getUTCDay()];
}

export function fmtDate(date: string): string {
  const d = parse(date);
  return `${weekdayShort(date)} ${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`;
}

export function weekdayShort(date: string): string {
  return weekdayOf(date).slice(0, 3);
}

export function fmtLongDate(date: string): string {
  const d = parse(date);
  return `${weekdayOf(date)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function fmtAed(value: number): string {
  return `AED ${Math.round(value).toLocaleString("en-US")}`;
}

export function fmtNum(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function fmtKg(value: number): string {
  return `${value.toFixed(1)} kg`;
}

export function fmtPct(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function relativeToToday(iso: string): string {
  const day = iso.slice(0, 10);
  const today = todayISO();
  if (day === today) return "today";
  if (day === addDays(today, -1)) return "yesterday";
  return fmtDate(day);
}

export function nowIso(): string {
  return new Date().toISOString();
}
