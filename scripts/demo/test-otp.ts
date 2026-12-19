/**
 * Supabase Auth's test phone numbers (`sms_test_otp`): a comma-separated list of
 * `<number without +>=<6-digit code>`. A listed number signs in with its code and no text is sent.
 * Helpers to add or remove the demo riders' numbers without touching anyone else's entries.
 */

export const SIX_DIGITS = /^\d{6}$/;

/** Parses Supabase's list into number → code, skipping blank or malformed entries. */
export function parseTestOtp(value: string | null | undefined): Map<string, string> {
  const entries = new Map<string, string>();
  for (const part of (value ?? "").split(",")) {
    const [number, code] = part.split("=").map((piece) => piece.trim());
    if (number && code) entries.set(number, code);
  }
  return entries;
}

/** Writes the list back in Supabase's format, numbers sorted so reruns give the same string. */
export function formatTestOtp(entries: ReadonlyMap<string, string>): string {
  return [...entries.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([number, code]) => `${number}=${code}`)
    .join(",");
}

/** E.164 (+63…) to Supabase's form (63…). */
export function withoutPlus(phone: string): string {
  return phone.startsWith("+") ? phone.slice(1) : phone;
}

/** The list with every demo number set to `code`; other numbers keep their codes. */
export function withDemoNumbers(
  current: string | null | undefined,
  phones: readonly string[],
  code: string,
): string {
  if (!SIX_DIGITS.test(code)) throw new Error("The demo riders' code must be 6 digits.");
  const entries = parseTestOtp(current);
  for (const phone of phones) entries.set(withoutPlus(phone), code);
  return formatTestOtp(entries);
}

/** The list without the demo numbers; other numbers keep their codes. */
export function withoutDemoNumbers(
  current: string | null | undefined,
  phones: readonly string[],
): string {
  const entries = parseTestOtp(current);
  for (const phone of phones) entries.delete(withoutPlus(phone));
  return formatTestOtp(entries);
}
