import { describe, expect, it } from "vitest";
import { recordsUrl } from "./records-query";

describe("recordsUrl", () => {
  it("leaves unset filters out of the address", () => {
    expect(
      recordsUrl("/api/admin/console/orders", { tab: "live", q: "", zoneId: undefined, page: 2 }),
    ).toBe("/api/admin/console/orders?tab=live&page=2");
  });

  it("encodes searches", () => {
    expect(recordsUrl("/x", { q: "Lola Nena's & Co" })).toBe("/x?q=Lola+Nena%27s+%26+Co");
  });

  it("returns the bare path when nothing is set", () => {
    expect(recordsUrl("/x", {})).toBe("/x");
  });
});
