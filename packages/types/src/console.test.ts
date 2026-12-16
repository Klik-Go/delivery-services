import { describe, expect, it } from "vitest";
import { ConsoleSearchQuerySchema } from "./console";

describe("console search query", () => {
  it("trims the term and needs at least two characters", () => {
    expect(ConsoleSearchQuerySchema.parse({ q: "  KG-20 " })).toEqual({ q: "KG-20" });
    expect(ConsoleSearchQuerySchema.safeParse({ q: " a " }).success).toBe(false);
  });

  it("refuses very long terms and control characters", () => {
    expect(ConsoleSearchQuerySchema.safeParse({ q: "x".repeat(65) }).success).toBe(false);
    expect(ConsoleSearchQuerySchema.safeParse({ q: "ab\u0000" }).success).toBe(false);
  });
});
