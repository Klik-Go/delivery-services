import { ConsolePayoutsQuerySchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { FakeClock, FakeConsolePayouts, MemoryAuditLog, OpsState, sessionUser } from "../testing";
import type { ConsolePayoutRow } from "./payouts";
import { ConsolePayoutsService } from "./payouts";

// Wednesday 2026-12-16 in Manila: the current settlement week is Dec 14 to Dec 20.
const NOW = new Date("2026-12-16T05:30:00Z");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);

let sequence = 0;
function payout(over: Partial<ConsolePayoutRow>): ConsolePayoutRow {
  sequence += 1;
  return {
    id: `payout-${String(sequence)}`,
    code: `PO-${String(30_000 + sequence)}`,
    partyType: "merchant",
    partyId: "m-1",
    partyName: "Kusina ni Mang Ben",
    periodStart: "2026-12-07",
    periodEnd: "2026-12-13",
    earningsCentavos: 12_844_000,
    cashNettedCentavos: 0,
    amountCentavos: 12_844_000,
    status: "draft",
    account: {
      method: "bank",
      accountName: "Ben Cruz",
      accountNumber: "0012 3456",
      bankName: "BPI",
    },
    reference: null,
    paidAt: null,
    failureReason: null,
    ...over,
  };
}

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsolePayouts();
  return { query, service: new ConsolePayoutsService({ access, query, clock }) };
}

const parse = (input: Record<string, unknown> = {}) => ConsolePayoutsQuerySchema.parse(input);

describe("ConsolePayoutsService", () => {
  it("is for admins only", async () => {
    const { service } = world();
    const list = await service.list(coordinator, parse());
    const exported = await service.exportRows(coordinator, { tab: "all" } as never);
    expect(list.ok ? null : list.error.code).toBe("FORBIDDEN");
    expect(exported.ok).toBe(false);
  });

  it("names statuses the way finance talks about them and filters by payee and method", async () => {
    const { query, service } = world();
    query.payouts.push(
      payout({ status: "draft" }),
      payout({ status: "approved" }),
      payout({ status: "paid" }),
      payout({ status: "failed", partyType: "rider", partyName: "Dennis Ocampo" }),
      payout({
        status: "draft",
        account: {
          method: "gcash",
          accountName: "Ben Cruz",
          accountNumber: "09175550142",
          bankName: null,
        },
      }),
    );

    const all = await service.list(admin, parse());
    const riders = await service.list(admin, parse({ party: "rider" }));
    const gcash = await service.list(admin, parse({ method: "gcash" }));
    const search = await service.list(admin, parse({ q: "dennis" }));

    expect(all.ok && all.value.counts).toEqual({
      all: 5,
      scheduled: 2,
      processing: 1,
      paid: 1,
      on_hold: 1,
    });
    expect(riders.ok && riders.value.total).toBe(1);
    expect(gcash.ok && gcash.value.total).toBe(1);
    expect(search.ok && search.value.rows[0]?.status).toBe("failed");
  });

  it("names the week the next settlement pays", async () => {
    const { query, service } = world();
    query.statsValue = { ...query.statsValue, onHold: 2 };
    const result = await service.list(admin, parse());
    expect(result.ok && result.value.stats).toMatchObject({
      onHold: 2,
      nextWeek: { start: "2026-12-14", end: "2026-12-20" },
    });
  });

  it("exports the tab without paging", async () => {
    const { query, service } = world();
    for (let index = 0; index < 25; index += 1) query.payouts.push(payout({ status: "paid" }));
    const result = await service.exportRows(admin, { tab: "paid" } as never);
    expect(result.ok && result.value).toHaveLength(25);
  });
});
