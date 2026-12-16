import { describe, expect, it } from "vitest";
import { formatDistance } from "./format-distance";

describe("formatDistance", () => {
  it("shows kilometres with one decimal from 1 km", () => {
    expect(formatDistance(1130)).toBe("1.1 km");
  });

  it("rounds short distances to 50 m and never shows 0 m", () => {
    expect(formatDistance(420)).toBe("400 m");
    expect(formatDistance(10)).toBe("50 m");
  });
});
