import { AuthorizationService, OwnerSalesService, type SessionUser } from "@klikgo/core";
import {
  FakeClock,
  InMemoryOwnerSalesQuery,
  MemoryLogger,
  sessionUser,
} from "@klikgo/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state: { user: SessionUser | null; container: unknown } = { user: null, container: null };

vi.mock("@/server/auth/session", () => ({ getSessionUser: () => Promise.resolve(state.user) }));
vi.mock("@/server/container", () => ({ getContainer: () => state.container }));

const { GET } = await import("./route");
const { GET: EXPORT } = await import("./export/route");

const LOLA = "11111111-1111-4111-8111-111111111111";
const MANGGA = "22222222-2222-4222-8222-222222222222";
// Sunday 27 Dec 2026, 8 PM in Manila.
const NOW = new Date("2026-12-27T12:00:00Z");
const owner = sessionUser("owner", [
  { role: "merchant_owner", merchantId: LOLA },
  { role: "merchant_owner", merchantId: MANGGA },
]);

const request = (path: string): Request => new Request(`http://localhost${path}`);

interface Body {
  data: {
    period: { fromDay: string; toDay: string };
    storeId: string | null;
    current: { money: { grossCentavos: number }; netCentavos: number };
    orders: { code: string }[];
  } | null;
  error: { code: string } | null;
}

describe("GET /api/merchant/sales", () => {
  beforeEach(() => {
    const query = new InMemoryOwnerSalesQuery();
    query.stores.set(LOLA, "Lutong Bahay ni Lola Ising");
    query.stores.set(MANGGA, "Mangga ng Zambales");
    query.sales.push({
      id: "order-1",
      code: "KG-000001",
      merchantId: LOLA,
      status: "delivered",
      method: "cod",
      placedAt: new Date("2026-12-26T04:00:00Z"),
      acceptedAt: new Date("2026-12-26T04:01:00Z"),
      readyAt: new Date("2026-12-26T04:16:00Z"),
      deliveredAt: new Date("2026-12-26T04:40:00Z"),
      subtotalCentavos: 20_000,
      commissionCentavos: 4_000,
      earnedCentavos: 16_000,
      items: [{ name: "Tapsilog", quantity: 2, lineCentavos: 20_000 }],
    });
    const authz = new AuthorizationService();
    state.container = {
      logger: new MemoryLogger(),
      ownerSales: new OwnerSalesService({ query, authz, clock: new FakeClock(NOW) }),
    };
  });

  it("shows the owner's sales for the last 7 days of all their stores", async () => {
    state.user = owner;

    const response = await GET(request("/api/merchant/sales"));
    const body = (await response.json()) as Body;

    expect(response.status).toBe(200);
    expect(body.data?.period).toMatchObject({ fromDay: "2026-12-21", toDay: "2026-12-27" });
    expect(body.data?.storeId).toBeNull();
    expect(body.data?.current.money.grossCentavos).toBe(20_000);
    expect(body.data?.current.netCentavos).toBe(16_000);
    expect(body.data?.orders.map((o) => o.code)).toEqual(["KG-000001"]);
  });

  it("narrows to one store the owner owns", async () => {
    state.user = owner;

    const response = await GET(request(`/api/merchant/sales?period=today&store=${MANGGA}`));
    const body = (await response.json()) as Body;

    expect(response.status).toBe(200);
    expect(body.data?.storeId).toBe(MANGGA);
    expect(body.data?.orders).toEqual([]);
  });

  it("rejects a period the page does not offer", async () => {
    state.user = owner;

    const response = await GET(request("/api/merchant/sales?period=forever"));

    expect(response.status).toBe(400);
  });

  it("refuses a store the owner does not own", async () => {
    state.user = owner;

    const response = await GET(
      request("/api/merchant/sales?store=33333333-3333-4333-8333-333333333333"),
    );

    expect(response.status).toBe(403);
  });

  it("refuses branch staff, who receive orders but do not see sales", async () => {
    state.user = sessionUser("branch", [{ role: "merchant_staff", merchantId: LOLA }]);

    const response = await GET(request("/api/merchant/sales"));

    expect(response.status).toBe(403);
  });

  it("refuses someone who is not signed in", async () => {
    state.user = null;

    expect((await GET(request("/api/merchant/sales"))).status).toBe(401);
  });
});

describe("GET /api/merchant/sales/export", () => {
  it("downloads the period's orders as CSV", async () => {
    state.user = owner;

    const response = await EXPORT(request("/api/merchant/sales/export?period=7d"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toContain(
      "klikgo-sales-2026-12-21-to-2026-12-27.csv",
    );
    expect(await response.text()).toContain("KG-000001");
  });

  it("refuses branch staff", async () => {
    state.user = sessionUser("branch", [{ role: "merchant_staff", merchantId: LOLA }]);

    expect((await EXPORT(request("/api/merchant/sales/export"))).status).toBe(403);
  });
});
