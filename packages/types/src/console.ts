import { z } from "zod";

/** Shortest and longest global-search term the console accepts. */
export const CONSOLE_SEARCH_MIN = 2;
export const CONSOLE_SEARCH_MAX = 64;

/** `GET /api/admin/search?q=` — the console's global search box. */
export const ConsoleSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(CONSOLE_SEARCH_MIN)
    .max(CONSOLE_SEARCH_MAX)
    // Control characters never belong in a search term.
    .refine(
      (value) =>
        [...value].every((char) => char.charCodeAt(0) > 0x1f && char.charCodeAt(0) !== 0x7f),
      "Invalid search.",
    ),
});
export type ConsoleSearchQuery = z.infer<typeof ConsoleSearchQuerySchema>;

export const CONSOLE_SEARCH_KINDS = ["order", "merchant", "person", "promo"] as const;
export type ConsoleSearchKind = (typeof CONSOLE_SEARCH_KINDS)[number];
