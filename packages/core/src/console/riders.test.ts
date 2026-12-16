import { ConsoleRidersQuerySchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { FakeClock, FakeConsoleRiders, MemoryAuditLog, OpsState, sessionUser } from "../testing";
import type { ConsoleRiderRow } from "./riders";
import { ConsoleRidersService } from "./riders";

const NOW = new Date("2026-12-16T05:30:00Z");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);
const MAKATI = "makati";
const BGC = "6c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
const CEBU = "7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f";

let sequence = 0;
function rider(
  over: Partial<ConsoleRiderRow & { activeOrderId: string | null }>,
): ConsoleRiderRow & { activeOrderId: string | null } {
  sequence += 1;
  return {
    id: `rider-${String(sequence)}`,
    name: "Paolo Reyes",
    phone: "+639175550142",
    zoneId: MAKATI,
    zoneName: "Makati CBD",
    vehicleType: "motorcycle",
    plateNo: "NBC 4821",
    status: "active",
    isOnline: true,
    onDelivery: false,
    ratingAvg: 4.9,
    ratingCount: 120,
    deliveriesToday: 14,
    documents: "verified",
    appliedAt: NOW,
    activeOrderId: null,
    ...over,
  };
}

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsoleRiders();
  const applied: { userId: string; zoneId: string; plateNo: string | null }[] = [];
  const zones = new Set([MAKATI, BGC, CEBU]);
  const service = new ConsoleRidersService({
    access,
    query,
    clock,
    onboarding: {
      zoneExists: (zoneId) => Promise.resolve(zones.has(zoneId)),
      apply: (input) => {
        if (applied.some((a) => a.userId === input.userId)) return Promise.resolve(null);
        applied.push({ userId: input.userId, zoneId: input.zoneId, plateNo: input.plateNo });
        return Promise.resolve(`rider-new-${String(applied.length)}`);
      },
    },
  });
  return { state, query, applied, zones, service };
}

const parse = (input: Record<string, unknown> = {}) => ConsoleRidersQuerySchema.parse(input);

describe("ConsoleRidersService.list", () => {
  it("counts online, pending and suspended riders and filters by vehicle", async () => {
    const { query, service } = world();
    query.riders.push(
      rider({}),
      rider({ isOnline: false }),
      rider({ status: "pending_kyc", isOnline: false, documents: "pending" }),
      rider({ status: "suspended", isOnline: false, vehicleType: "bicycle" }),
      rider({ zoneId: CEBU }),
    );

    const all = await service.list(coordinator, parse());
    const bikes = await service.list(admin, parse({ vehicle: "bicycle" }));

    expect(all.ok && all.value.counts).toEqual({ all: 4, online: 1, pending: 1, suspended: 1 });
    expect(bikes.ok && bikes.value.total).toBe(1);
  });

  it("shows nothing for a zone outside the coordinator's", async () => {
    const { query, service } = world();
    query.riders.push(rider({ zoneId: CEBU }));
    const result = await service.list(coordinator, parse({ zoneId: CEBU }));
    expect(result.ok && result.value.counts.all).toBe(0);
    expect(result.ok && result.value.stats.avgRating).toBeNull();
  });

  it("exports without paging, inside the person's zones", async () => {
    const { query, service } = world();
    for (let index = 0; index < 22; index += 1) query.riders.push(rider({}));
    const all = await service.exportRows(admin, { tab: "all" } as never);
    const outside = await service.exportRows(coordinator, { tab: "all", zoneId: CEBU } as never);
    const refused = await service.exportRows(null, { tab: "all" } as never);
    expect(all.ok && all.value).toHaveLength(22);
    expect(outside.ok && outside.value).toEqual([]);
    expect(refused.ok).toBe(false);
    expect((await service.list(null, parse())).ok).toBe(false);
  });
});

describe("ConsoleRidersService.update", () => {
  it("changes vehicle and plate with a reason in the audit log", async () => {
    const { query, state, service } = world();
    const row = rider({});
    query.riders.push(row);

    const result = await service.update(coordinator, row.id, {
      vehicleType: "bicycle",
      plateNo: null,
      reason: "Switched to a bicycle",
    });

    expect(result.ok).toBe(true);
    expect(query.riders[0]).toMatchObject({ vehicleType: "bicycle", plateNo: null });
    expect(state.audit.at(-1)).toMatchObject({
      action: "rider.update",
      meta: { reason: "Switched to a bicycle", previousZoneId: null },
    });
  });

  it("moves a rider to another zone only when both zones are theirs and no job is running", async () => {
    const { query, state, service } = world();
    const busy = rider({ activeOrderId: "order-1" });
    const free = rider({});
    query.riders.push(busy, free);

    const mid = await service.update(admin, busy.id, { zoneId: BGC, reason: "Moved house" });
    const outside = await service.update(coordinator, free.id, { zoneId: CEBU, reason: "Moving" });
    const unknown = await service.update(admin, free.id, {
      zoneId: "8c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f",
      reason: "Moving",
    });
    const moved = await service.update(admin, free.id, { zoneId: BGC, reason: "Moved house" });

    expect(mid.ok ? null : mid.error.message).toMatch(/current delivery/);
    expect(outside.ok ? null : outside.error.code).toBe("NOT_FOUND");
    expect(unknown.ok ? null : unknown.error.code).toBe("NOT_FOUND");
    expect(moved.ok).toBe(true);
    expect(state.audit.at(-1)?.meta).toMatchObject({ zoneId: BGC, previousZoneId: MAKATI });
  });

  it("hides riders outside the person's zones", async () => {
    const { query, service } = world();
    const far = rider({ zoneId: CEBU });
    query.riders.push(far);
    const result = await service.update(coordinator, far.id, { plateNo: "ABC 123", reason: "Fix" });
    const missing = await service.update(admin, "nope", { plateNo: "ABC 123", reason: "Fix" });
    expect(result.ok ? null : result.error.code).toBe("NOT_FOUND");
    expect(missing.ok ? null : missing.error.code).toBe("NOT_FOUND");
    expect((await service.update(null, far.id, { reason: "x" } as never)).ok).toBe(false);
  });
});

describe("ConsoleRidersService.create", () => {
  const input = {
    phone: "0917 555 0142",
    fullName: "Paolo Reyes",
    zoneId: MAKATI,
    vehicleType: "motorcycle" as const,
    plateNo: "NBC 4821",
    payoutAccountName: "Paolo Reyes",
  };

  it("signs up an existing account as an applicant, once", async () => {
    const { query, applied, state, service } = world();
    query.users.set("+639175550142", "user-paolo");

    const first = await service.create(coordinator, input);
    const second = await service.create(coordinator, input);

    expect(first.ok && first.value.riderId).toBe("rider-new-1");
    expect(applied[0]).toEqual({ userId: "user-paolo", zoneId: MAKATI, plateNo: "NBC 4821" });
    expect(state.audit.at(-1)).toMatchObject({ action: "rider.create", entityId: "rider-new-1" });
    expect(second.ok ? null : second.error.message).toMatch(/already rides/);
  });

  it("asks the person to sign in first, and checks the number and zone", async () => {
    const { query, service } = world();
    query.users.set("+639175550142", "user-paolo");
    const noAccount = await service.create(admin, { ...input, phone: "0918 000 0000" });
    const badPhone = await service.create(admin, { ...input, phone: "1234567" });
    const outside = await service.create(coordinator, { ...input, zoneId: CEBU });
    const noZone = await service.create(admin, {
      ...input,
      zoneId: "8c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f",
    });
    const noPlate = await service.create(admin, { ...input, plateNo: undefined });

    expect(noAccount.ok ? null : noAccount.error.message).toMatch(/sign in to the rider app/);
    expect(badPhone.ok ? null : badPhone.error.code).toBe("VALIDATION_FAILED");
    expect(outside.ok ? null : outside.error.code).toBe("NOT_FOUND");
    expect(noZone.ok ? null : noZone.error.code).toBe("NOT_FOUND");
    expect(noPlate.ok).toBe(true);
    expect((await service.create(null, input)).ok).toBe(false);
  });
});
