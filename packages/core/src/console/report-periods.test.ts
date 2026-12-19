import { describe, expect, it } from "vitest";
import {
  addDays,
  daysIn,
  isoWeekday,
  manilaDay,
  nextRunAfter,
  periodBounds,
  periodForRun,
  periodLabel,
} from "./report-periods";

describe("report calendar (Manila time)", () => {
  it("reads the Manila day of an instant, which runs eight hours ahead of UTC", () => {
    expect(manilaDay(new Date("2026-12-14T15:59:59Z"))).toBe("2026-12-14");
    expect(manilaDay(new Date("2026-12-14T16:00:00Z"))).toBe("2026-12-15");
  });

  it("steps across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("knows Monday is 1 and Sunday is 7", () => {
    expect(isoWeekday("2026-12-14")).toBe(1);
    expect(isoWeekday("2026-12-20")).toBe(7);
  });

  it("spans whole Manila days", () => {
    const bounds = periodBounds({ from: "2026-12-14", to: "2026-12-15" });
    expect(bounds.start.toISOString()).toBe("2026-12-13T16:00:00.000Z");
    expect(bounds.end.toISOString()).toBe("2026-12-15T16:00:00.000Z");
    expect(daysIn({ from: "2026-12-14", to: "2026-12-15" })).toBe(2);
  });
});

describe("when a scheduled report runs next", () => {
  it("runs a daily report at its hour today when that hour is still ahead", () => {
    const next = nextRunAfter(
      { frequency: "daily", weekday: null, monthDay: null, hour: 7 },
      new Date("2026-12-14T22:00:00Z"), // 6:00 AM Manila, Dec 15
    );
    expect(next.toISOString()).toBe("2026-12-14T23:00:00.000Z"); // 7:00 AM Manila, Dec 15
  });

  it("moves a daily report to tomorrow once its hour has passed (never the same instant)", () => {
    const at = new Date("2026-12-14T23:00:00Z");
    const next = nextRunAfter({ frequency: "daily", weekday: null, monthDay: null, hour: 7 }, at);
    expect(next.toISOString()).toBe("2026-12-15T23:00:00.000Z");
  });

  it("runs a weekly report on its weekday", () => {
    const next = nextRunAfter(
      { frequency: "weekly", weekday: 5, monthDay: null, hour: 9 },
      new Date("2026-12-14T02:00:00Z"), // Monday
    );
    expect(manilaDay(next)).toBe("2026-12-18");
    expect(isoWeekday(manilaDay(next))).toBe(5);
  });

  it("runs a monthly report on its day, next month when this month's has passed", () => {
    const next = nextRunAfter(
      { frequency: "monthly", weekday: null, monthDay: 1, hour: 6 },
      new Date("2026-12-14T02:00:00Z"),
    );
    expect(next.toISOString()).toBe("2026-12-31T22:00:00.000Z"); // Jan 1, 6:00 AM Manila
  });

  it("refuses a timing that can never happen", () => {
    expect(() =>
      nextRunAfter({ frequency: "weekly", weekday: 9, monthDay: null, hour: 6 }, new Date()),
    ).toThrow(RangeError);
  });
});

describe("the days a scheduled run covers", () => {
  it("covers yesterday for a daily report", () => {
    expect(periodForRun("daily", "2026-12-15")).toEqual({ from: "2026-12-14", to: "2026-12-14" });
  });

  it("covers the seven days before for a weekly report (Monday's run: last week)", () => {
    expect(periodForRun("weekly", "2026-12-14")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
  });

  it("covers the whole month before for a monthly report, across a year end", () => {
    expect(periodForRun("monthly", "2027-01-01")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodForRun("monthly", "2027-03-05")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
  });
});

describe("period labels", () => {
  it("names a single day, a range in one month, across months and across years", () => {
    expect(periodLabel({ from: "2026-12-15", to: "2026-12-15" })).toBe("Dec 15, 2026");
    expect(periodLabel({ from: "2026-12-09", to: "2026-12-15" })).toBe("Dec 9 – 15, 2026");
    expect(periodLabel({ from: "2026-11-30", to: "2026-12-06" })).toBe("Nov 30 – Dec 6, 2026");
    expect(periodLabel({ from: "2026-12-28", to: "2027-01-03" })).toBe(
      "Dec 28, 2026 – Jan 3, 2027",
    );
  });
});
