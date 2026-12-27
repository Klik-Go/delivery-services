import { beforeEach, describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { InMemoryStoreSummaryRepository, sessionUser } from "../testing";
import { MyStoresService } from "./my-stores-service";

describe("MyStoresService", () => {
  let summaries: InMemoryStoreSummaryRepository;
  let service: MyStoresService;

  beforeEach(() => {
    summaries = new InMemoryStoreSummaryRepository();
    summaries.add("store-a", { name: "Lutong Bahay", isOpen: true });
    summaries.add("store-b", { name: "Mangga ng Zambales", isOpen: true, waitingCount: 2 });
    summaries.add("store-c", { name: "Kape at Pandesal" });
    summaries.add("store-x", { name: "Someone else's store", waitingCount: 5 });
    service = new MyStoresService({ summaries, authz: new AuthorizationService() });
  });

  it("lists an owner's stores with waiting orders first, then by name", async () => {
    const owner = sessionUser("owner", [
      { role: "merchant_owner", merchantId: "store-a" },
      { role: "merchant_owner", merchantId: "store-b" },
      { role: "merchant_owner", merchantId: "store-c" },
    ]);

    const listed = await service.list(owner);

    expect(listed.ok && listed.value.stores.map((s) => s.name)).toEqual([
      "Mangga ng Zambales",
      "Kape at Pandesal",
      "Lutong Bahay",
    ]);
    expect(listed.ok && listed.value.totalWaiting).toBe(2);
  });

  it("never shows a store the person does not work for", async () => {
    const owner = sessionUser("owner", [{ role: "merchant_owner", merchantId: "store-a" }]);

    const listed = await service.list(owner);

    expect(listed.ok && listed.value.stores.map((s) => s.merchantId)).toEqual(["store-a"]);
    expect(listed.ok && listed.value.totalWaiting).toBe(0);
  });

  it("says whether the person owns each store or works there as staff", async () => {
    const person = sessionUser("mixed", [
      { role: "merchant_owner", merchantId: "store-a" },
      { role: "merchant_staff", merchantId: "store-c" },
    ]);

    const listed = await service.list(person);

    expect(listed.ok && listed.value.stores.map((s) => [s.merchantId, s.role])).toEqual([
      ["store-c", "staff"],
      ["store-a", "owner"],
    ]);
  });

  it("refuses an admin with no store of their own (the console is their surface)", async () => {
    const admin = sessionUser("admin", [{ role: "admin" }]);

    const listed = await service.list(admin);

    expect(!listed.ok && listed.error.code).toBe("FORBIDDEN");
  });

  it("gives an empty list when the person's stores are gone", async () => {
    const owner = sessionUser("owner", [{ role: "merchant_owner", merchantId: "store-gone" }]);

    const listed = await service.list(owner);

    expect(listed).toEqual({ ok: true, value: { stores: [], totalWaiting: 0 } });
  });

  it("refuses someone who is not signed in or is a customer", async () => {
    const customer = sessionUser("customer", [{ role: "customer" }], "aal1");

    const anonymous = await service.list(null);
    const refused = await service.list(customer);

    expect(!anonymous.ok && anonymous.error.code).toBe("UNAUTHORIZED");
    expect(!refused.ok && refused.error.code).toBe("FORBIDDEN");
  });

  it("asks staff to verify their second factor first", async () => {
    const unverified = sessionUser(
      "owner",
      [{ role: "merchant_owner", merchantId: "store-a" }],
      "aal1",
    );

    const listed = await service.list(unverified);

    expect(!listed.ok && listed.error.message).toBe("Verify your authenticator code first.");
  });
});
