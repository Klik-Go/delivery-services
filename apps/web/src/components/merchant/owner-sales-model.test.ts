import { describe, expect, it } from "vitest";
import { changeOf, heatLevel, salesSearch } from "./owner-sales-model";

describe("salesSearch", () => {
  it("sends only the period and store for a preset period", () => {
    expect(salesSearch({ period: "30d", from: "2026-12-01", to: "2026-12-02", store: "s1" })).toBe(
      "period=30d&store=s1",
    );
  });

  it("sends the chosen days for a custom period and leaves out an unchosen store", () => {
    expect(salesSearch({ period: "custom", from: "2026-12-01", to: "2026-12-07", store: "" })).toBe(
      "period=custom&from=2026-12-01&to=2026-12-07",
    );
  });
});

describe("changeOf", () => {
  it("gives the whole-percent change against the period before", () => {
    expect(changeOf(15_000, 10_000)).toBe(50);
    expect(changeOf(5_000, 10_000)).toBe(-50);
  });

  it("has nothing to compare with when the period before was empty or unknown", () => {
    expect(changeOf(15_000, 0)).toBeNull();
    expect(changeOf(null, 10)).toBeNull();
  });
});

describe("heatLevel", () => {
  it("shades the busiest hour darkest and leaves empty hours blank", () => {
    expect(heatLevel(0, 8)).toBe(0);
    expect(heatLevel(1, 8)).toBe(1);
    expect(heatLevel(8, 8)).toBe(4);
  });
});
