import type { ReportFrequency } from "@klikgo/types";

/*
 * Calendar rules for reports, in Manila time. The Philippines has no daylight saving, so Manila
 * is always UTC+8 and a Manila wall-clock time maps to exactly one instant.
 */

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A Manila calendar day as YYYY-MM-DD. */
export type Day = string;

/** The Manila days a report covers, both ends included. */
export interface ReportPeriod {
  readonly from: Day;
  readonly to: Day;
}

/** When a scheduled report is made: its frequency, day and hour (Manila). */
export interface ReportTiming {
  readonly frequency: ReportFrequency;
  /** ISO weekday, 1 = Monday (weekly). */
  readonly weekday: number | null;
  /** Day of the month, 1–28 (monthly). */
  readonly monthDay: number | null;
  readonly hour: number;
}

interface Parts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

function parts(day: Day): Parts {
  const [year, month, date] = day.split("-").map(Number);
  return { year: year ?? 1970, month: month ?? 1, day: date ?? 1 };
}

function format(year: number, month: number, day: number): Day {
  const at = new Date(Date.UTC(year, month - 1, day));
  return at.toISOString().slice(0, 10);
}

/** The Manila calendar day of an instant. */
export function manilaDay(instant: Date): Day {
  return new Date(instant.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10);
}

/** `days` days after (or before) a day. */
export function addDays(day: Day, days: number): Day {
  const { year, month, day: date } = parts(day);
  return format(year, month, date + days);
}

/** ISO weekday of a day: 1 = Monday … 7 = Sunday. */
export function isoWeekday(day: Day): number {
  const { year, month, day: date } = parts(day);
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** The instant a Manila day starts (00:00 Manila). */
export function manilaDayStart(day: Day): Date {
  const { year, month, day: date } = parts(day);
  return new Date(Date.UTC(year, month - 1, date) - MANILA_OFFSET_MS);
}

/** The instant a Manila day and hour starts. */
export function manilaHour(day: Day, hour: number): Date {
  return new Date(manilaDayStart(day).getTime() + hour * 60 * 60 * 1000);
}

/** Whole days from `from` to `to` (both included). */
export function daysIn(period: ReportPeriod): number {
  return (
    Math.round(
      (manilaDayStart(period.to).getTime() - manilaDayStart(period.from).getTime()) / DAY_MS,
    ) + 1
  );
}

/** The instants a period spans: from the first day's start to the day after the last. */
export function periodBounds(period: ReportPeriod): { readonly start: Date; readonly end: Date } {
  return { start: manilaDayStart(period.from), end: manilaDayStart(addDays(period.to, 1)) };
}

function runsOn(timing: ReportTiming, day: Day): boolean {
  switch (timing.frequency) {
    case "daily":
      return true;
    case "weekly":
      return isoWeekday(day) === timing.weekday;
    case "monthly":
      return parts(day).day === timing.monthDay;
  }
}

/**
 * The next time a schedule runs strictly after `after`. A monthly day is at most the 28th, so
 * every month has one; the search never needs more than two months.
 */
export function nextRunAfter(timing: ReportTiming, after: Date): Date {
  const first = manilaDay(after);
  for (let offset = 0; offset <= 62; offset += 1) {
    const day = addDays(first, offset);
    if (!runsOn(timing, day)) continue;
    const at = manilaHour(day, timing.hour);
    if (at.getTime() > after.getTime()) return at;
  }
  // Unreachable for valid timings (weekday 1–7, month day 1–28).
  throw new RangeError("No run day found for this schedule.");
}

/**
 * The days a scheduled run covers, from the day it runs: a daily report covers the day before,
 * a weekly one the seven days before (Monday's run covers the last Monday-to-Sunday week), and a
 * monthly one the whole calendar month before.
 */
export function periodForRun(frequency: ReportFrequency, runDay: Day): ReportPeriod {
  switch (frequency) {
    case "daily": {
      const day = addDays(runDay, -1);
      return { from: day, to: day };
    }
    case "weekly":
      return { from: addDays(runDay, -7), to: addDays(runDay, -1) };
    case "monthly": {
      const { year, month } = parts(runDay);
      const first = format(year, month - 1, 1);
      const last = format(year, month, 0);
      return { from: first, to: last };
    }
  }
}

/** "Dec 15, 2026" or "Dec 9 – 15, 2026" for a period, in English (files and alerts). */
export function periodLabel(period: ReportPeriod): string {
  const name = (day: Day, options: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(
      new Date(`${day}T00:00:00Z`),
    );
  if (period.from === period.to) return name(period.from, { dateStyle: "medium" });
  const a = parts(period.from);
  const b = parts(period.to);
  if (a.year === b.year && a.month === b.month) {
    return `${name(period.from, { month: "short", day: "numeric" })} – ${String(b.day)}, ${String(b.year)}`;
  }
  if (a.year === b.year) {
    return `${name(period.from, { month: "short", day: "numeric" })} – ${name(period.to, { dateStyle: "medium" })}`;
  }
  return `${name(period.from, { dateStyle: "medium" })} – ${name(period.to, { dateStyle: "medium" })}`;
}
