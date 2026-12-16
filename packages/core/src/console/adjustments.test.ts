import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import {
  FakeClock,
  FakeLedgerAdjustments,
  MemoryAuditLog,
  MemoryLogger,
  OpsState,
  sessionUser,
} from "../testing";
import { LedgerAdjustmentService, adjustmentTxn } from "./adjustments";

const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);
const STORE = "0b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const RIDER = "1b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

function world() {
  const clock = new FakeClock(new Date("2026-12-16T05:30:00Z"));
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const adjustments = new FakeLedgerAdjustments();
  adjustments.parties_.merchant.push({ id: STORE, name: "Brew Lab Café", detail: "BGC" });
  adjustments.parties_.rider.push({ id: RIDER, name: "Paolo Reyes", detail: "Makati CBD" });
  adjustments.orderCodes.set("KG-20418", "order-1");
  const service = new LedgerAdjustmentService({ access, adjustments, logger: new MemoryLogger() });
  return { state, adjustments, service };
}

const credit = {
  partyType: "merchant" as const,
  partyId: STORE,
  direction: "credit" as const,
  amountCentavos: 15_000,
  reason: "Goodwill for a missing item",
};

describe("adjustmentTxn", () => {
  it("credits the payable and books the other side as a manual adjustment, balanced", () => {
    const ledger = adjustmentTxn("rider", RIDER, 5_000, "Fuel top-up");
    expect(ledger.lines).toEqual([
      expect.objectContaining({ account: "manual_adjustments", debitCentavos: 5_000 }),
      expect.objectContaining({
        account: "rider_payable",
        partyType: "rider",
        partyId: RIDER,
        creditCentavos: 5_000,
      }),
    ]);
  });

  it("reverses direction for a charge", () => {
    const ledger = adjustmentTxn("merchant", STORE, -2_000, "Overpaid last week");
    expect(ledger.lines).toEqual([
      expect.objectContaining({ account: "manual_adjustments", creditCentavos: 2_000 }),
      expect.objectContaining({ account: "merchant_payable", debitCentavos: 2_000 }),
    ]);
  });
});

describe("LedgerAdjustmentService", () => {
  it("lets only admins adjust money", async () => {
    const { service } = world();
    const result = await service.create(coordinator, credit);
    const parties = await service.parties(coordinator, "merchant", "brew");
    expect(result.ok ? null : result.error.code).toBe("FORBIDDEN");
    expect(parties.ok).toBe(false);
  });

  it("finds stores and riders to adjust", async () => {
    const { service } = world();
    const found = await service.parties(admin, "rider", "paolo");
    expect(found.ok && found.value.map((p) => p.name)).toEqual(["Paolo Reyes"]);
  });

  it("books a credit with its order and audits it", async () => {
    const { service, adjustments, state } = world();

    const result = await service.create(admin, { ...credit, orderCode: "KG-20418" });

    expect(result.ok && result.value).toEqual({
      id: "adj-1",
      reference: "ADJ-1001",
      amountCentavos: 15_000,
    });
    expect(adjustments.saved[0]).toMatchObject({ orderId: "order-1", createdBy: "admin-1" });
    expect(state.audit.at(-1)).toMatchObject({
      action: "ledger.adjustment",
      entityType: "ledger_adjustments",
      meta: { amountCentavos: 15_000, reason: "Goodwill for a missing item" },
    });
  });

  it("books a charge as a negative amount", async () => {
    const { service, adjustments } = world();
    await service.create(admin, {
      ...credit,
      partyType: "rider",
      partyId: RIDER,
      direction: "charge",
    });
    expect(adjustments.saved[0]?.amountCentavos).toBe(-15_000);
  });

  it("refuses unknown stores and order codes", async () => {
    const { service } = world();
    const store = await service.create(admin, {
      ...credit,
      partyId: "9b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
    });
    const rider = await service.create(admin, {
      ...credit,
      partyType: "rider",
      partyId: "9b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
    });
    const order = await service.create(admin, { ...credit, orderCode: "KG-1" });
    expect(store.ok ? null : store.error.message).toMatch(/Store/);
    expect(rider.ok ? null : rider.error.message).toMatch(/Rider/);
    expect(order.ok ? null : order.error.code).toBe("VALIDATION_FAILED");
  });

  it("reverses an adjustment once, with the opposite amount and a linked reason", async () => {
    const { service, adjustments, state } = world();
    await service.create(admin, credit);

    const reversed = await service.reverse(admin, "adj-1", "Booked to the wrong store");
    const again = await service.reverse(admin, "adj-1", "Twice");
    const ofReversal = await service.reverse(admin, "adj-2", "Undo the undo");

    expect(reversed.ok && reversed.value.amountCentavos).toBe(-15_000);
    expect(adjustments.saved[1]).toMatchObject({
      reversesId: "adj-1",
      reason: "Reverses ADJ-1001: Booked to the wrong store",
    });
    expect(state.audit.at(-1)?.action).toBe("ledger.adjustment_reverse");
    expect(again.ok ? null : again.error.code).toBe("CONFLICT");
    expect(ofReversal.ok ? null : ofReversal.error.message).toMatch(/already a reversal/);
  });

  it("loses a reversal race gracefully and refuses unknown adjustments", async () => {
    const { service, adjustments } = world();
    await service.create(admin, credit);
    adjustments.raceOnReverse = true;

    const raced = await service.reverse(admin, "adj-1", "Duplicate click");
    const missing = await service.reverse(admin, "nope", "Nothing");
    const refused = await service.reverse(coordinator, "adj-1", "Not mine");

    expect(raced.ok ? null : raced.error.code).toBe("CONFLICT");
    expect(missing.ok ? null : missing.error.code).toBe("NOT_FOUND");
    expect(refused.ok).toBe(false);
  });
});
