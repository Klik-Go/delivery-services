import { AuthorizationService, MyStoresService, type SessionUser } from "@klikgo/core";
import { InMemoryStoreSummaryRepository, MemoryLogger, sessionUser } from "@klikgo/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state: { user: SessionUser | null; container: unknown } = { user: null, container: null };

vi.mock("@/server/auth/session", () => ({ getSessionUser: () => Promise.resolve(state.user) }));
vi.mock("@/server/container", () => ({ getContainer: () => state.container }));

const { GET } = await import("./route");

const request = (): Request => new Request("http://localhost/api/merchant/stores");

describe("GET /api/merchant/stores", () => {
  beforeEach(() => {
    const summaries = new InMemoryStoreSummaryRepository();
    summaries.add("store-a", { name: "Lutong Bahay", isOpen: true });
    summaries.add("store-b", { name: "Mangga ng Zambales", isOpen: true, waitingCount: 1 });
    const authz = new AuthorizationService();
    state.container = {
      logger: new MemoryLogger(),
      authz,
      myStores: new MyStoresService({ summaries, authz }),
    };
  });

  it("lists the owner's stores with the waiting orders at each", async () => {
    state.user = sessionUser("owner", [
      { role: "merchant_owner", merchantId: "store-a" },
      { role: "merchant_owner", merchantId: "store-b" },
    ]);

    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(((await response.json()) as { data: unknown }).data).toEqual({
      stores: [
        {
          merchantId: "store-b",
          name: "Mangga ng Zambales",
          isOpen: true,
          waitingCount: 1,
          role: "owner",
        },
        {
          merchantId: "store-a",
          name: "Lutong Bahay",
          isOpen: true,
          waitingCount: 0,
          role: "owner",
        },
      ],
      totalWaiting: 1,
    });
  });

  it("refuses someone who is not signed in", async () => {
    state.user = null;

    const response = await GET(request());

    expect(response.status).toBe(401);
  });

  it("refuses a customer", async () => {
    state.user = sessionUser("carmen", [{ role: "customer" }], "aal1");

    const response = await GET(request());

    expect(response.status).toBe(403);
  });
});
