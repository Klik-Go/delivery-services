import { AuthorizationService, ConsoleAccess, PointsService, type SessionUser } from "@klikgo/core";
import {
  FakePointsSettings,
  InMemoryPointsLedger,
  MemoryAuditLog,
  MemoryLogger,
  OpsState,
  sessionUser,
} from "@klikgo/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const customer = sessionUser("carmen", [{ role: "customer" }], "aal1");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "zone-1" }]);

const state: { user: SessionUser | null; container: unknown } = { user: null, container: null };

vi.mock("@/server/auth/session", () => ({ getSessionUser: () => Promise.resolve(state.user) }));
vi.mock("@/server/container", () => ({ getContainer: () => state.container }));

const { GET: customerPoints } = await import("./route");
const { GET: adminTotals } = await import("../../admin/settings/points/route");

let settings = new FakePointsSettings();

async function world(): Promise<void> {
  const now = new Date("2026-12-27T05:00:00Z");
  const ledger = new InMemoryPointsLedger(() => now);
  ledger.orders.push({
    id: "o1",
    customerId: "carmen",
    subtotalCentavos: 35_000,
    paidCentavos: 38_900,
    deliveredAt: now,
  });
  settings = new FakePointsSettings();
  const authz = new AuthorizationService();
  const points = new PointsService({
    ledger,
    reader: ledger,
    settings,
    access: new ConsoleAccess(authz, new MemoryAuditLog(new OpsState(() => now))),
    logger: new MemoryLogger(),
  });
  await points.processDue();
  state.container = { logger: new MemoryLogger(), authz, points };
}

async function body(response: Response): Promise<{ data: unknown; error: unknown }> {
  return (await response.json()) as { data: unknown; error: unknown };
}

describe("points routes (Phase 14.10)", () => {
  beforeEach(async () => {
    await world();
    state.user = customer;
  });

  it("shows a customer nothing while points are not launched", async () => {
    const response = await customerPoints(new Request("http://localhost/api/rewards/points"));
    expect(response.status).toBe(404);
    expect((await body(response)).data).toBeNull();
  });

  it("shows a customer their points and tier once launched", async () => {
    settings.value = { ...settings.value, launched: true };
    const response = await customerPoints(new Request("http://localhost/api/rewards/points"));
    expect(response.status).toBe(200);
    expect((await body(response)).data).toEqual({
      points: 35,
      tier: "member",
      next: { tier: "silver", pointsToGo: 465 },
      centavosPerPoint: 1000,
    });
  });

  it("asks a signed-out visitor to sign in", async () => {
    state.user = null;
    settings.value = { ...settings.value, launched: true };
    const response = await customerPoints(new Request("http://localhost/api/rewards/points"));
    expect(response.status).toBe(401);
  });

  it("gives admins the totals while points are still hidden", async () => {
    state.user = admin;
    const response = await adminTotals(new Request("http://localhost/api/admin/settings/points"));
    expect(response.status).toBe(200);
    expect((await body(response)).data).toMatchObject({
      launched: false,
      customers: 1,
      points: 35,
      silver: 0,
      gold: 0,
      ordersToRecord: 0,
    });
  });

  it("keeps the totals from coordinators and customers", async () => {
    for (const user of [coordinator, customer]) {
      state.user = user;
      const response = await adminTotals(new Request("http://localhost/api/admin/settings/points"));
      expect(response.status).toBe(403);
    }
  });
});
