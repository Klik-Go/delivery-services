import { describe, expect, it } from "vitest";
import { formatClock, formatSlot } from "./format-time";

describe("customer clock times", () => {
  it("shows store hours in 12-hour form", () => {
    expect(formatClock("17:00")).toBe("5:00 PM");
    expect(formatClock("07:30")).toBe("7:30 AM");
    expect(formatClock("00:00")).toBe("12:00 AM");
    expect(formatClock("12:15")).toBe("12:15 PM");
  });

  it("shows a delivery slot in Manila time", () => {
    expect(formatSlot("2026-11-02T09:00:00.000Z")).toBe("5:00 PM");
    expect(formatSlot("2026-11-02T01:30:00.000Z")).toBe("9:30 AM");
  });
});
