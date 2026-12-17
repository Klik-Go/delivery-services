import { describe, expect, it } from "vitest";
import { areaStatus, manilaMonthStart, promoStatus, slugFor } from "./catalog";

const NOW = new Date("2026-12-16T05:30:00Z");
const base = {
  isActive: true,
  startsAt: new Date("2026-12-01T00:00:00+08:00"),
  endsAt: new Date("2026-12-31T23:59:00+08:00"),
  redemptions: 10,
  maxRedemptions: 1000,
  discountGivenCentavos: 50_000,
  budgetCentavos: null,
};

describe("promoStatus", () => {
  it("reads a running code as active", () => {
    expect(promoStatus(base, NOW)).toBe("active");
  });

  it("reads a code that has not started as scheduled", () => {
    expect(promoStatus({ ...base, startsAt: new Date("2026-12-24T00:00:00+08:00") }, NOW)).toBe(
      "scheduled",
    );
  });

  it("reads a switched-off code as paused", () => {
    expect(promoStatus({ ...base, isActive: false }, NOW)).toBe("paused");
  });

  it("reads a code past its end, out of uses or out of budget as expired, even when paused", () => {
    expect(promoStatus({ ...base, endsAt: new Date("2026-12-10T00:00:00Z") }, NOW)).toBe("expired");
    expect(promoStatus({ ...base, redemptions: 1000 }, NOW)).toBe("expired");
    expect(promoStatus({ ...base, isActive: false, budgetCentavos: 50_000 }, NOW)).toBe("expired");
  });
});

describe("areaStatus", () => {
  it("reads a switched-on area as live, whatever its launch day", () => {
    expect(areaStatus({ isActive: true, launchesOn: "2027-01-15" }, "2026-12-16")).toBe("live");
  });

  it("reads an off area with a launch day ahead as coming soon, and otherwise as paused", () => {
    expect(areaStatus({ isActive: false, launchesOn: "2027-01-15" }, "2026-12-16")).toBe(
      "coming_soon",
    );
    expect(areaStatus({ isActive: false, launchesOn: "2026-12-16" }, "2026-12-16")).toBe("paused");
    expect(areaStatus({ isActive: false, launchesOn: null }, "2026-12-16")).toBe("paused");
  });
});

describe("slugFor", () => {
  it("makes a short URL-safe slug from a name", () => {
    expect(slugFor("Best Seller!", 48)).toBe("best-seller");
    expect(slugFor("Café Ñora", 48)).toBe("cafe-nora");
    expect(slugFor("BGC, Taguig", 60)).toBe("bgc-taguig");
  });

  it("cuts long names without a trailing dash, and gives up on names without letters", () => {
    expect(slugFor("abc def", 4)).toBe("abc");
    expect(slugFor("!!", 48)).toBeNull();
    expect(slugFor("Store", 48)).toBe("store");
  });
});

describe("manilaMonthStart", () => {
  it("starts the month at Manila midnight, also on the first evening UTC", () => {
    expect(manilaMonthStart(NOW).toISOString()).toBe("2026-11-30T16:00:00.000Z");
    expect(manilaMonthStart(new Date("2026-11-30T17:00:00Z")).toISOString()).toBe(
      "2026-11-30T16:00:00.000Z",
    );
  });
});
