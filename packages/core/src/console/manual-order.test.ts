import type { PlaceOrderRequest } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import type { PlacedOrder } from "../ordering/order-service";
import { ConflictError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import type { AppError } from "../shared/errors";
import {
  FakeClock,
  FakeManualOrderLookup,
  MemoryAuditLog,
  OpsState,
  sessionUser,
} from "../testing";
import type { ManualOrderAddress } from "./manual-order";
import { ManualOrderService } from "./manual-order";

const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);
const customer = sessionUser("cust-1", [{ role: "customer" }], "aal1");
const STORE = "0b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const OTHER_STORE = "1b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const ADDRESS = "2b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const ITEM = "3b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

const home: ManualOrderAddress = {
  id: ADDRESS,
  label: "Home",
  street: "123 Ayala Ave",
  landmark: "Beside the bakery",
  barangay: "San Lorenzo",
  city: "Makati",
  notes: "Gate is blue",
  contactPhone: "+639171234567",
  lat: 14.55,
  lng: 121.02,
};

function world(placed: Result<PlacedOrder, AppError> = ok(placedOrder())) {
  const clock = new FakeClock(new Date("2026-12-16T05:30:00Z"));
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const lookup = new FakeManualOrderLookup();
  lookup.stores.set(STORE, "makati");
  lookup.stores.set(OTHER_STORE, "cebu");
  lookup.customers.set("+639171234567", { user: customer, name: "Bea", addresses: [home] });
  const calls: { request: PlaceOrderRequest; actorId: string; key: string }[] = [];
  const service = new ManualOrderService({
    access,
    lookup,
    newKey: () => `manual-key-${String(calls.length + 1).padStart(8, "0")}`,
    orders: {
      placeOrder: (request, context) => {
        calls.push({ request, actorId: context.actor.id, key: context.idempotencyKey });
        return Promise.resolve(placed);
      },
    },
  });
  return { state, lookup, calls, service };
}

function placedOrder(): PlacedOrder {
  return {
    orderId: "order-1",
    code: "KG-20500",
    status: "placed",
    totalCentavos: 45_500,
    paymentMethod: "cod",
    checkoutUrl: null,
  };
}

const URLS = { success: (id: string) => `/orders/${id}`, cancel: (id: string) => `/orders/${id}` };
const input = (over: Record<string, unknown> = {}) => ({
  customerPhone: "0917 123 4567",
  merchantId: STORE,
  addressId: ADDRESS,
  items: [{ itemId: ITEM, quantity: 2, optionIds: [] }],
  reason: "Customer called the hotline",
  ...over,
});

describe("ManualOrderService", () => {
  it("looks a customer up by any way of typing their number, without exposing map pins", async () => {
    const { service } = world();

    const found = await service.customer(admin, "+63 917-123-4567");

    expect(found.ok && found.value.name).toBe("Bea");
    expect(found.ok && found.value.addresses[0]).not.toHaveProperty("lat");
  });

  it("asks the customer to sign in first when the number has no account", async () => {
    const { service } = world();
    const missing = await service.customer(admin, "0918 000 0000");
    const landline = await service.customer(admin, "02 8123 4567");

    expect(missing.ok ? null : missing.error.message).toMatch(/sign in to the app once/);
    expect(landline.ok ? null : landline.error.code).toBe("VALIDATION_FAILED");
  });

  it("places a cash order as the customer, to their saved address, and audits who did it", async () => {
    const { service, calls, state } = world();

    const placed = await service.place(coordinator, input(), URLS);

    expect(placed.ok && placed.value.code).toBe("KG-20500");
    expect(calls[0]?.actorId).toBe("cust-1");
    expect(calls[0]?.request).toMatchObject({
      merchantId: STORE,
      paymentMethod: "cod",
      tipCentavos: 0,
      dropoff: { lat: 14.55, lng: 121.02 },
      address: { label: "Home", landmark: "Beside the bakery", contactPhone: "+639171234567" },
    });
    expect(calls[0]?.key).toMatch(/^manual-key-/);
    expect(state.audit.at(-1)).toMatchObject({
      actorId: "coord-1",
      action: "order.manual_create",
      entityId: "order-1",
      meta: { reason: "Customer called the hotline", customerId: "cust-1" },
    });
  });

  it("keeps coordinators to stores in their zones", async () => {
    const { service, calls } = world();
    const outside = await service.place(coordinator, input({ merchantId: OTHER_STORE }), URLS);
    const unknown = await service.place(
      admin,
      input({ merchantId: "9b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b" }),
      URLS,
    );

    expect(outside.ok ? null : outside.error.code).toBe("NOT_FOUND");
    expect(unknown.ok ? null : unknown.error.code).toBe("NOT_FOUND");
    expect(calls).toHaveLength(0);
  });

  it("refuses an address that is not the customer's or lacks a landmark", async () => {
    const { service, lookup } = world();
    const notTheirs = await service.place(
      admin,
      input({ addressId: "4b6f6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b" }),
      URLS,
    );
    lookup.customers.set("+639171234567", {
      user: customer,
      name: "Bea",
      addresses: [
        { ...home, landmark: null, street: null, barangay: null, city: null, notes: null },
      ],
    });
    const bare = await service.place(admin, input(), URLS);

    expect(notTheirs.ok ? null : notTheirs.error.code).toBe("NOT_FOUND");
    expect(bare.ok ? null : bare.error.message).toMatch(/landmark/);
  });

  it("passes checkout's refusal through and records nothing", async () => {
    const { service, state } = world(err(new ConflictError("This store is closed right now.")));
    const before = state.audit.length;

    const placed = await service.place(admin, input(), URLS);

    expect(placed.ok ? null : placed.error.message).toMatch(/closed/);
    expect(state.audit).toHaveLength(before);
  });

  it("refuses people outside the console", async () => {
    const { service } = world();
    expect((await service.customer(null, "09171234567")).ok).toBe(false);
    expect((await service.place(customer, input(), URLS)).ok).toBe(false);
    expect((await service.place(admin, input({ customerPhone: "123" }), URLS)).ok).toBe(false);
  });
});
