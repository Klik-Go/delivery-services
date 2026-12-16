import { describe, expect, it } from "vitest";
import { bars, sparklinePoints, stack } from "./chart-geometry";

describe("chart geometry", () => {
  it("draws a sparkline with the highest value at the top", () => {
    expect(sparklinePoints([0, 5, 10], 100, 20)).toBe("0,20 50,10 100,0");
    expect(sparklinePoints([3, 3], 100, 20)).toBe("0,10 100,10");
    expect(sparklinePoints([], 100, 20)).toBe("");
  });

  it("scales bars to the busiest value and keeps empty hours visible as a stub", () => {
    const drawn = bars([0, 5, 10], 30, 100, 2);
    expect(drawn.map((b) => b.height)).toEqual([1, 50, 100]);
    expect(drawn[2]).toEqual({ x: 21, y: 0, width: 8, height: 100 });
  });

  it("splits a stacked bar into whole units that always fill it", () => {
    expect(stack([211, 131, 200], 100)).toEqual([39, 24, 37]);
    expect(stack([1, 1, 1], 100).reduce((a, b) => a + b, 0)).toBe(100);
    expect(stack([0, 0], 100)).toEqual([0, 0]);
  });
});
