import { z } from "zod";

/**
 * Plain messages for the address fields customers fill in (saved addresses, checkout, Pabili).
 * Without them zod's defaults ("Too small: expected string to have >=3 characters") reached the
 * customer as-is, with no hint of which field to fix.
 */
export const ADDRESS_FIELD_MESSAGES = {
  label: "Give this address a name, like Home or Lola's house.",
  labelTooLong: "Keep the name to {max} characters or fewer.",
  street: "Keep the house number and street to {max} characters or fewer.",
  landmark: "Add a landmark the rider can look for, like a store, church or gate color.",
  landmarkTooLong: "Keep the landmark to {max} characters or fewer.",
  barangay: "Enter your barangay.",
  barangayTooLong: "Keep the barangay to {max} characters or fewer.",
  city: "Enter your city or municipality.",
  cityTooLong: "Keep the city or municipality to {max} characters or fewer.",
  notes: "Keep the notes for the rider to {max} characters or fewer.",
  contactPhone: "Enter a contact number, like 0917 123 4567.",
  contactPhoneTooLong: "That number is too long. Use a format like 0917 123 4567.",
} as const;

const withMax = (message: string, max: number): string => message.replace("{max}", String(max));

/**
 * A trimmed text field whose every failure (missing, too short, too long) reads as a plain
 * sentence. `required` covers a missing value and anything under `min` characters.
 */
export function addressText(
  min: number,
  max: number,
  messages: { readonly required?: string; readonly tooLong: string },
): z.ZodString {
  const required = messages.required ?? withMax(messages.tooLong, max);
  return z
    .string({ error: required })
    .trim()
    .min(min, { error: required })
    .max(max, { error: withMax(messages.tooLong, max) });
}

/** Address label ("Home", "Work", a name the customer types for "Other"). */
export const addressLabel = (max: number): z.ZodString =>
  addressText(1, max, {
    required: ADDRESS_FIELD_MESSAGES.label,
    tooLong: ADDRESS_FIELD_MESSAGES.labelTooLong,
  });

/**
 * Landmark: at least three characters, which still fits short real ones like "BDO" or "7-11"
 * while refusing a stray letter the rider can't use.
 */
export const addressLandmark = (): z.ZodString =>
  addressText(3, 200, {
    required: ADDRESS_FIELD_MESSAGES.landmark,
    tooLong: ADDRESS_FIELD_MESSAGES.landmarkTooLong,
  });

/** Optional house number and street. */
export const addressStreet = (): z.ZodString =>
  addressText(0, 200, { tooLong: ADDRESS_FIELD_MESSAGES.street });

/** Barangay; one character is enough for numbered ones ("Barangay 7" or just "7"). */
export const addressBarangay = (min: 0 | 1): z.ZodString =>
  addressText(min, 100, {
    required: ADDRESS_FIELD_MESSAGES.barangay,
    tooLong: ADDRESS_FIELD_MESSAGES.barangayTooLong,
  });

/** City or municipality. */
export const addressCity = (min: 0 | 1): z.ZodString =>
  addressText(min, 100, {
    required: ADDRESS_FIELD_MESSAGES.city,
    tooLong: ADDRESS_FIELD_MESSAGES.cityTooLong,
  });

/** Optional notes for the rider. */
export const addressNotes = (): z.ZodString =>
  addressText(0, 300, { tooLong: ADDRESS_FIELD_MESSAGES.notes });

/** Contact number the rider can reach: 7–20 characters, as typed (spaces and +63 allowed). */
export const addressContactPhone = (): z.ZodString =>
  addressText(7, 20, {
    required: ADDRESS_FIELD_MESSAGES.contactPhone,
    tooLong: ADDRESS_FIELD_MESSAGES.contactPhoneTooLong,
  });

/** The first message per field from a failed parse, keyed by the field's top-level name. */
export function firstIssueByField(
  issues: readonly { readonly path: readonly PropertyKey[] | string; readonly message: string }[],
): Record<string, string> {
  const byField: Record<string, string> = {};
  for (const issue of issues) {
    const path = typeof issue.path === "string" ? issue.path.split(".") : issue.path;
    const field = path[0];
    if (field === undefined) continue;
    const key = String(field);
    byField[key] ??= issue.message;
  }
  return byField;
}
