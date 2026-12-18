import { ConsoleLogsQuerySchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { FakeClock, FakeConsoleLogs, MemoryAuditLog, OpsState, sessionUser } from "../testing";
import { ConsoleLogsService, logLevel, logWindow, type ConsoleLogRow } from "./logs";

// 10:00 on 18 December in Manila.
const NOW = new Date("2026-12-18T02:00:00Z");
const HOUR = 3_600_000;
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);

function entry(
  id: string,
  action: string,
  hoursAgo: number,
  actor: string | null = "admin-1",
): ConsoleLogRow {
  return {
    id,
    at: new Date(NOW.getTime() - hoursAgo * HOUR),
    actorId: actor,
    actorName: actor === "admin-1" ? "Ada" : actor === "coord-1" ? "Cora" : null,
    actorRole: actor === "admin-1" ? "admin" : actor === "coord-1" ? "coordinator" : null,
    action,
    entityType: "orders",
    entityId: `${id}-record`,
    entityLabel: action === "order.refund" ? "KGO-1001" : null,
    ip: "203.0.113.7",
    level: logLevel(action),
    meta: { reason: "Testing" },
  };
}

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsoleLogs();
  query.entries.push(
    entry("e1", "auth.sign_in", 1),
    entry("e2", "order.refund", 2),
    entry("e3", "payout.failed", 3, null),
    entry("e4", "auth.failed", 4, null),
    entry("e5", "console.export", 5),
    entry("e6", "zone.update", 6, "coord-1"),
    // Yesterday in Manila (before 00:00 +08:00), and three weeks ago.
    entry("e7", "user.disable", 11),
    entry("e8", "promo.create", 24 * 21),
  );
  const service = new ConsoleLogsService({ access, query, clock });
  return { state, service };
}

const parse = (input: Record<string, unknown> = {}) => ConsoleLogsQuerySchema.parse(input);

describe("logLevel", () => {
  it("marks failed payouts and erasures critical, risky changes as warnings, the rest info", () => {
    expect(logLevel("payout.failed")).toBe("critical");
    expect(logLevel("user.disable")).toBe("warning");
    expect(logLevel("order.update")).toBe("info");
  });
});

describe("logWindow", () => {
  it("covers whole Manila days", () => {
    expect(logWindow({ range: "today" }, NOW)).toEqual({
      from: new Date("2026-12-17T16:00:00Z"),
      to: new Date("2026-12-18T16:00:00Z"),
    });
    expect(logWindow({ range: "7d" }, NOW).from).toEqual(new Date("2026-12-11T16:00:00Z"));
    expect(logWindow({ range: "30d" }, NOW).from).toEqual(new Date("2026-11-18T16:00:00Z"));
  });

  it("takes a custom range inclusive of both days, open-ended on either side", () => {
    expect(logWindow({ range: "custom", from: "2026-12-01", to: "2026-12-02" }, NOW)).toEqual({
      from: new Date("2026-11-30T16:00:00Z"),
      to: new Date("2026-12-02T16:00:00Z"),
    });
    expect(logWindow({ range: "custom", from: undefined, to: "2026-12-02" }, NOW).from).toEqual(
      new Date(0),
    );
    expect(logWindow({ range: "custom", from: "2026-12-01", to: undefined }, NOW).to).toEqual(
      new Date("2026-12-18T16:00:00Z"),
    );
  });
});

describe("ConsoleLogsService.list", () => {
  it("shows today's entries newest first with tab counts, today's figures and the people in the log", async () => {
    const { service } = world();

    const page = await service.list(admin, parse());

    expect(page.ok).toBe(true);
    if (!page.ok) return;
    expect(page.value.rows.map((row) => row.id)).toEqual(["e1", "e2", "e3", "e4", "e5", "e6"]);
    expect(page.value.counts).toEqual({
      all: 6,
      changes: 3,
      sign_ins: 2,
      warnings: 2,
      critical: 1,
    });
    expect(page.value.stats).toEqual({
      events: 6,
      people: 2,
      systemEvents: 1,
      changes: 3,
      warnings: 2,
      critical: 1,
    });
    expect(page.value.actors).toEqual([
      { id: "admin-1", name: "Ada" },
      { id: "coord-1", name: "Cora" },
    ]);
  });

  it("filters by tab, person, the system, search and date range", async () => {
    const { service } = world();
    const ids = async (input: Record<string, unknown>) => {
      const page = await service.list(admin, parse(input));
      return page.ok ? page.value.rows.map((row) => row.id) : [];
    };

    expect(await ids({ tab: "sign_ins" })).toEqual(["e1", "e4"]);
    expect(await ids({ tab: "critical" })).toEqual(["e3"]);
    expect(await ids({ actor: "system" })).toEqual(["e3", "e4"]);
    expect(await ids({ actor: "00000000-0000-4000-8000-000000000001" })).toEqual([]);
    expect(await ids({ q: "kgo-1001" })).toEqual(["e2"]);
    expect(await ids({ range: "7d", tab: "warnings" })).toEqual(["e2", "e4", "e7"]);
    expect(await ids({ range: "30d", q: "promo" })).toEqual(["e8"]);
    expect(await ids({ range: "custom", from: "2026-12-17", to: "2026-12-17" })).toEqual(["e7"]);
  });

  it("is for admins only", async () => {
    const { service } = world();
    const refused = await service.list(coordinator, parse());
    expect(!refused.ok && refused.error.code).toBe("FORBIDDEN");
  });
});

describe("ConsoleLogsService.exportCsv", () => {
  it("exports what the filters show and audits the download", async () => {
    const { state, service } = world();
    const { page: _page, ...input } = parse({ tab: "warnings" });

    const csv = await service.exportCsv(admin, input);

    expect(csv.ok && csv.value.filename).toBe("klikgo-activity-log-2026-12-18.csv");
    expect(csv.ok && csv.value.body.trim().split("\n")).toHaveLength(3);
    expect(state.audit.at(-1)).toMatchObject({
      action: "console.export",
      entityType: "audit_logs",
    });
    expect((await service.exportCsv(coordinator, input)).ok).toBe(false);
  });
});
