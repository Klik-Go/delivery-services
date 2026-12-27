import { describe, expect, it } from "vitest";
import {
  batchesOf,
  cronOutcome,
  hoursSince,
  inviteCounts,
  inviteState,
  matchesQuery,
  oldest,
  pageOf,
  shareBps,
} from "./tool-lists";

const NOW = new Date("2026-12-27T05:00:00Z");

describe("matchesQuery", () => {
  it("matches everything when the search is empty", () => {
    expect(matchesQuery("  ", ["anything"])).toBe(true);
  });

  it("finds every word across the fields, ignoring case and accents", () => {
    expect(matchesQuery("nino kg-2041", ["Santo Niño", null, "KG-20418"])).toBe(true);
  });

  it("rejects a row that misses one of the words", () => {
    expect(matchesQuery("cold rice", ["Cold when it arrived"])).toBe(false);
  });
});

describe("pageOf", () => {
  const rows = Array.from({ length: 45 }, (_, index) => index);

  it("returns the asked page with the total", () => {
    const slice = pageOf(rows, 2, 20);
    expect(slice.rows).toEqual(rows.slice(20, 40));
    expect(slice).toMatchObject({ page: 2, pageSize: 20, total: 45 });
  });

  it("moves back to the last page when the list got shorter", () => {
    expect(pageOf(rows.slice(0, 5), 3, 20)).toMatchObject({ page: 1, total: 5 });
  });

  it("shows page 1 of an empty list", () => {
    expect(pageOf([], 4)).toEqual({ rows: [], page: 1, pageSize: 20, total: 0 });
  });
});

describe("hoursSince and oldest", () => {
  it("counts whole hours and never goes negative", () => {
    expect(hoursSince("2026-12-27T01:30:00Z", NOW)).toBe(3);
    expect(hoursSince("2026-12-28T00:00:00Z", NOW)).toBe(0);
    expect(hoursSince(null, NOW)).toBeNull();
  });

  it("picks the oldest time", () => {
    expect(oldest(["2026-12-26T00:00:00Z", "2026-12-20T00:00:00Z", "2026-12-25T00:00:00Z"])).toBe(
      "2026-12-20T00:00:00Z",
    );
    expect(oldest([])).toBeNull();
  });
});

describe("invite states", () => {
  const base = { expiresAt: null, sentAt: null, redeemedAt: null };

  it("calls a used code used even after it expired", () => {
    expect(
      inviteState(
        { ...base, redeemedAt: "2026-12-01T00:00:00Z", expiresAt: "2026-12-02T00:00:00Z" },
        NOW,
      ),
    ).toBe("used");
  });

  it("calls an unused code past its date expired, then texted, then open", () => {
    expect(inviteState({ ...base, expiresAt: "2026-12-26T00:00:00Z" }, NOW)).toBe("expired");
    expect(inviteState({ ...base, sentAt: "2026-12-26T00:00:00Z" }, NOW)).toBe("sent");
    expect(inviteState({ ...base, expiresAt: "2027-01-26T00:00:00Z" }, NOW)).toBe("open");
  });

  it("counts the codes in each state", () => {
    expect(
      inviteCounts(
        [base, { ...base, sentAt: "2026-12-26T00:00:00Z" }, { ...base, redeemedAt: "2026-12-26" }],
        NOW,
      ),
    ).toEqual({ open: 1, sent: 1, used: 1, expired: 0 });
  });

  it("lists each batch once in first-seen order", () => {
    expect(batchesOf([{ batch: "Flyers" }, { batch: "Stores" }, { batch: "Flyers" }])).toEqual([
      "Flyers",
      "Stores",
    ]);
  });
});

describe("shareBps", () => {
  it("works out a share in basis points", () => {
    expect(shareBps(1, 8)).toBe(1_250);
  });

  it("has no share of nothing", () => {
    expect(shareBps(0, 0)).toBeNull();
  });
});

describe("cronOutcome", () => {
  it("reads pg_cron's statuses", () => {
    expect(cronOutcome("succeeded")).toBe("ok");
    expect(cronOutcome("running")).toBe("running");
    expect(cronOutcome("failed")).toBe("failed");
    expect(cronOutcome(null)).toBe("never");
  });
});
