/*
 * Pure helpers for the console's tool pages (Phase 14.2f: Support messages, Low ratings, Invites,
 * System status, Pilot KPIs, Settings). Their APIs return whole lists, so search, tabs and pages
 * are worked out in the browser with these functions.
 */

/** How many rows a tool list shows per page (the same as the records lists). */
export const TOOL_PAGE_SIZE = 20;

/** Lower-case, accent-free text for matching ("Niño" finds "nino"). */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** Whether every word of `query` appears in one of `fields` (an empty query matches all). */
export function matchesQuery(
  query: string,
  fields: readonly (string | null | undefined)[],
): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold(fields.filter((field): field is string => Boolean(field)).join(" "));
  return words.every((word) => haystack.includes(word));
}

export interface PageSlice<Row> {
  readonly rows: readonly Row[];
  /** The page shown, moved back when the list got shorter (after a search or a resolve). */
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

/** One page of `rows`; a page past the end shows the last page instead of an empty table. */
export function pageOf<Row>(
  rows: readonly Row[],
  page: number,
  pageSize: number = TOOL_PAGE_SIZE,
): PageSlice<Row> {
  const last = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page)), last);
  const start = (current - 1) * pageSize;
  return {
    rows: rows.slice(start, start + pageSize),
    page: current,
    pageSize,
    total: rows.length,
  };
}

/** Whole hours from `iso` to `now` (never negative); null without a time. */
export function hoursSince(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const ms = now.getTime() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / 3_600_000));
}

/** The oldest time in `values` (ISO strings), or null for an empty list. */
export function oldest(values: readonly string[]): string | null {
  let best: string | null = null;
  let bestMs = Number.POSITIVE_INFINITY;
  for (const value of values) {
    const ms = new Date(value).getTime();
    if (ms < bestMs) {
      bestMs = ms;
      best = value;
    }
  }
  return best;
}

export const INVITE_STATES = ["open", "sent", "used", "expired"] as const;
export type InviteState = (typeof INVITE_STATES)[number];

export interface InviteLike {
  readonly expiresAt: string | null;
  readonly sentAt: string | null;
  readonly redeemedAt: string | null;
}

/** Where a code stands: used wins over expired, expired over texted. */
export function inviteState(invite: InviteLike, now: Date): InviteState {
  if (invite.redeemedAt) return "used";
  if (invite.expiresAt !== null && new Date(invite.expiresAt).getTime() < now.getTime()) {
    return "expired";
  }
  return invite.sentAt ? "sent" : "open";
}

/** How many codes are in each state. */
export function inviteCounts(
  invites: readonly InviteLike[],
  now: Date,
): Record<InviteState, number> {
  const counts: Record<InviteState, number> = { open: 0, sent: 0, used: 0, expired: 0 };
  for (const invite of invites) counts[inviteState(invite, now)] += 1;
  return counts;
}

/** The batch names in first-seen order, without repeats. */
export function batchesOf(invites: readonly { readonly batch: string }[]): string[] {
  return [...new Set(invites.map((invite) => invite.batch))];
}

/** "12.5%" from basis points, or null when there is nothing to divide. */
export function shareBps(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 10_000);
}

/** A database schedule's last outcome, from pg_cron's free-text status. */
export function cronOutcome(lastStatus: string | null): "ok" | "failed" | "running" | "never" {
  if (lastStatus === null) return "never";
  const status = lastStatus.toLowerCase();
  if (status === "succeeded") return "ok";
  if (status === "running" || status === "starting" || status === "sending") return "running";
  return "failed";
}
