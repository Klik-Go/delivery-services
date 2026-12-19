import { z } from "zod";

/** Longest label an admin can put on a beta number ("Ate Lyn, Lucena"). */
export const BETA_TESTER_NOTE_MAX = 80;

/**
 * POST /api/admin/beta-testers: a number for the beta list (any way people type a Philippine
 * mobile; the service normalises it) and an optional label.
 */
export const BetaTesterAddSchema = z
  .object({
    phone: z.string().trim().min(1, "Enter a mobile number").max(30),
    note: z
      .string()
      .trim()
      .max(BETA_TESTER_NOTE_MAX, `Keep the label under ${String(BETA_TESTER_NOTE_MAX)} characters`)
      .optional(),
  })
  .strict();
export type BetaTesterAddInput = z.infer<typeof BetaTesterAddSchema>;

/** PUT /api/admin/beta-testers/switch: only numbers on the list may use the test code. */
export const BetaListSwitchSchema = z.object({ enabled: z.boolean() }).strict();
export type BetaListSwitchInput = z.infer<typeof BetaListSwitchSchema>;
