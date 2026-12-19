import { AddressInputSchema, firstIssueByField, type AddressInput } from "@klikgo/types";

/** The fields the address screen shows, as typed. */
export interface AddressFormFields {
  readonly label: string;
  readonly landmark: string;
  readonly street: string;
  readonly barangay: string;
  readonly city: string;
  readonly notes: string;
  readonly contactPhone: string;
}

/** Field name → the plain message to show beside it. */
export type AddressFieldErrors = Partial<Record<keyof AddressFormFields, string>>;

/** The order the fields appear on screen, so the first error found is the one nearest the top. */
export const ADDRESS_FIELD_ORDER: readonly (keyof AddressFormFields)[] = [
  "label",
  "street",
  "barangay",
  "city",
  "landmark",
  "notes",
  "contactPhone",
];

const isField = (key: string): key is keyof AddressFormFields =>
  (ADDRESS_FIELD_ORDER as readonly string[]).includes(key);

/** Keeps only messages for fields the screen shows, in screen order. */
export function toFieldErrors(byField: Readonly<Record<string, string>>): AddressFieldErrors {
  const errors: AddressFieldErrors = {};
  for (const key of ADDRESS_FIELD_ORDER) {
    const message = byField[key];
    if (message !== undefined && isField(key)) errors[key] = message;
  }
  return errors;
}

/**
 * Checks the address form with the same schema the server uses, before anything is sent, so
 * customers see which field to fix (and the delivery pin isn't changed by a form that can't save).
 */
export function checkAddressForm(
  fields: AddressFormFields,
  location: { readonly lat: number; readonly lng: number },
  isDefault: boolean,
): { ok: true; value: AddressInput } | { ok: false; errors: AddressFieldErrors } {
  const parsed = AddressInputSchema.safeParse({ ...fields, location, isDefault });
  if (parsed.success) return { ok: true, value: parsed.data };
  return { ok: false, errors: toFieldErrors(firstIssueByField(parsed.error.issues)) };
}

/** The first field with an error, in screen order (to move focus there). */
export function firstErrorField(errors: AddressFieldErrors): keyof AddressFormFields | undefined {
  return ADDRESS_FIELD_ORDER.find((key) => errors[key] !== undefined);
}
