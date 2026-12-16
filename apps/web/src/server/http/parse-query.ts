import { err, ok, ValidationError, type Result } from "@klikgo/core";
import type { z } from "zod";

/**
 * Validates a URL's query string with a zod schema from packages/types. Each key is read once
 * (the first value wins), so `?tab=a&tab=b` cannot turn a field into an array.
 */
export function parseQuery<S extends z.ZodType>(
  url: URL,
  schema: S,
): Result<z.infer<S>, ValidationError> {
  const raw: Record<string, string> = {};
  for (const [key, value] of url.searchParams) if (!(key in raw)) raw[key] = value;
  const parsed = schema.safeParse(raw);
  if (parsed.success) return ok(parsed.data);
  const issues = parsed.error.issues.map((issue) => ({
    path: issue.path.join(".") || "query",
    message: issue.message,
  }));
  return err(new ValidationError(issues[0]?.message ?? "Invalid filters.", issues));
}
