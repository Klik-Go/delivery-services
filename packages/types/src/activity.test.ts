import { describe, expect, it } from "vitest";
import { InboxReadSchema, StatementMonthSchema, TransactionQuerySchema } from "./activity";

describe("activity schemas", () => {
  it("marks all, or up to 100 named messages, read", () => {
    expect(InboxReadSchema.safeParse({ all: true }).success).toBe(true);
    expect(
      InboxReadSchema.safeParse({ ids: ["5eed0000-0000-4000-8000-0000000000e1"] }).success,
    ).toBe(true);
    expect(InboxReadSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(InboxReadSchema.safeParse({ ids: ["not-an-id"] }).success).toBe(false);
    expect(InboxReadSchema.safeParse({ all: false }).success).toBe(false);
  });

  it("defaults the transaction filter to all and refuses unknown ones", () => {
    expect(TransactionQuerySchema.parse({})).toEqual({ filter: "all" });
    expect(TransactionQuerySchema.safeParse({ filter: "tips" }).success).toBe(true);
    expect(TransactionQuerySchema.safeParse({ filter: "loans" }).success).toBe(false);
  });

  it("takes a statement month as YYYY-MM and nothing else", () => {
    expect(StatementMonthSchema.safeParse("2026-12").success).toBe(true);
    expect(StatementMonthSchema.safeParse("2026-01").success).toBe(true);
    for (const bad of ["2026-13", "2026-00", "2026-1", "26-12", "2026-12-01", "../x", ""]) {
      expect(StatementMonthSchema.safeParse(bad).success).toBe(false);
    }
  });
});
