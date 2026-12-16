import { err, ok, ValidationError, type Result } from "@klikgo/core";
import type { z } from "zod";

/**
 * Validates a URL's query string with a zod schema from packages/types. Each key is read once
 * (the first value wins), so `?tab=a&tab=b` cannot turn a field into an array. Keys go through a
 * Map and `Object.fromEntries`, which only creates own properties, so a key like `__proto__` can
 * never reach an object's prototype.
 */
export function parseQuery<S extends z.ZodType>(
  url: URL,
  schema: S,
): Result<z.infer<S>, ValidationError> {
  const first = new Map<string, string>();
  for (const [key, value] of url.searchParams) if (!first.has(key)) first.set(key, value);
  const parsed = schema.safeParse(Object.fromEntries(first));
  if (parsed.success) return ok(parsed.data);
  const issues = parsed.error.issues.map((issue) => ({
    path: issue.path.join(".") || "query",
    message: issue.message,
  }));
  return err(new ValidationError(issues[0]?.message ?? "Invalid filters.", issues));
}
