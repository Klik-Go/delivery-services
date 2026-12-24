/**
 * Hides Philippine phone numbers typed into a chat (docs/BUILD_PLAN.md Phase 14.8, Q44).
 *
 * Calls go through a private line so neither side sees the other's number; a number typed into a
 * chat would undo that. Matching is deliberately narrow (a number must look like a full
 * Philippine number) so prices, order codes, dates and plate numbers stay readable:
 *
 * - mobile: `09XX XXX XXXX`, `+63 9XX XXX XXXX`, `63 9XX…` and the bare `9XX XXX XXXX`;
 * - landline with its area code: `(02) 8XXX XXXX`, `045 XXX XXXX`, `+63 2 8XXX XXXX`.
 *
 * Digits may be split by spaces, dashes, dots, slashes or brackets (up to three in a row), as
 * people type them. Local landline numbers without an area code (`8123 4567`) are left alone:
 * they look too much like amounts and reference numbers.
 */

/** Shown in place of each hidden digit. */
export const MASK_CHAR = "•";

/** What may sit between two digits of one number. */
const SEP = "[\\s.\\-()/]{0,3}";
const D = `${SEP}\\d`;

/**
 * Not preceded by a digit or `+` (so part of a longer number is not taken), then a national or
 * international prefix, then exactly a mobile or a landline number, and not followed by another
 * digit. Letters may touch the number ("cp09171234567", "09171234567po"): hiding a number inside
 * a code costs little, and showing a number glued to a word defeats the point.
 */
const PHONE_PATTERN = new RegExp(
  [
    "(?<![\\p{N}+])",
    "(?:",
    // 0 or +63 / 63, then a mobile (9 + 9 digits) or a landline (area code 2–8 + 8 digits).
    `(?:\\+${SEP}63|63|0)${SEP}(?:9(?:${D}){9}|[2-8](?:${D}){8})`,
    "|",
    // A mobile typed without its leading 0: 9XX XXX XXXX.
    `9(?:${D}){9}`,
    ")",
    "(?!\\p{N})",
  ].join(""),
  "gu",
);

/** National digits kept at the front: the mobile network prefix (0917) or the area code (02 8, 045). */
const KEEP_FRONT_MOBILE = 4;
const KEEP_FRONT_LANDLINE = 3;
/** Digits kept at the end, so the reader can tell one hidden number from another. */
const KEEP_BACK = 2;

/**
 * Returns the text with every phone number masked, keeping the separators as typed:
 * `0917-123-4567` → `0917-•••-••67`, `+63 917 123 4567` → `+63 917 ••• ••67`.
 */
export function maskPhoneNumbers(text: string): string {
  return text.replace(PHONE_PATTERN, maskOne);
}

/** True when the text holds at least one number that `maskPhoneNumbers` would hide. */
export function hasPhoneNumber(text: string): boolean {
  return maskPhoneNumbers(text) !== text;
}

function maskOne(match: string): string {
  const digits = match.replace(/\D/g, "");
  // Digits before the national number: "63" for +63 / 63, none for 0 or a bare 9.
  const country = digits.startsWith("63") && digits.length >= 11 ? 2 : 0;
  const national = digits.slice(country);
  // A national number starts with its leading 0; a bare mobile lacks it, so it keeps one fewer.
  const leadingZero = national.startsWith("0") ? 0 : 1;
  const mobile = national.replace(/^0/, "").startsWith("9");
  const keepFront = country + (mobile ? KEEP_FRONT_MOBILE : KEEP_FRONT_LANDLINE) - leadingZero;
  const hideUntil = digits.length - KEEP_BACK;
  let index = 0;
  let out = "";
  for (const char of match) {
    if (/\d/.test(char)) {
      out += index >= keepFront && index < hideUntil ? MASK_CHAR : char;
      index += 1;
    } else {
      out += char;
    }
  }
  return out;
}
