/**
 * Clock times as customers read them (owner's choice, 2026-12-24): "5:00 PM", not "17:00".
 * Newer ICU puts a narrow no-break space before AM/PM; a plain space keeps copy and tests simple.
 */
const TWELVE_HOUR = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const plain = (text: string): string => text.replace(/[\u202f\u00a0]/g, " ");

/** "17:00" (a Manila wall-clock time from store hours) → "5:00 PM". */
export function formatClock(hhmm: string): string {
  const [hours = 0, minutes = 0] = hhmm.split(":").map(Number);
  // 00:00 in Manila is 16:00 UTC the day before; the date itself is never shown.
  return plain(TWELVE_HOUR.format(new Date(Date.UTC(2026, 0, 1, hours - 8, minutes))));
}

/** An instant (ISO) → its Manila time, "5:30 PM". */
export function formatSlot(iso: string): string {
  return plain(TWELVE_HOUR.format(new Date(iso)));
}
