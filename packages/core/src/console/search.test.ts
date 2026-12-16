import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { FakeConsoleSearch, MemoryAuditLog, OpsState, sessionUser } from "../testing";
import { ConsoleSearchService, SEARCH_LIMIT_PER_KIND } from "./search";

const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);

function world() {
  const access = new ConsoleAccess(
    new AuthorizationService(),
    new MemoryAuditLog(new OpsState(() => new Date())),
  );
  const query = new FakeConsoleSearch();
  query.records.push(
    { kind: "order", id: "o1", title: "KG-20418", detail: "Makati City", zoneId: "makati" },
    { kind: "order", id: "o2", title: "KG-20417", detail: "Pampanga", zoneId: "pampanga" },
    { kind: "merchant", id: "m1", title: "Kusina ni Mang Ben", detail: "Makati", zoneId: "makati" },
    { kind: "person", id: "r1", title: "Paolo Reyes", detail: "rider", zoneId: "makati" },
    { kind: "person", id: "s1", title: "Ana Reyes", detail: "coordinator", zoneId: null },
    { kind: "promo", id: "p1", title: "REYES10", detail: "active", zoneId: null },
  );
  return { query, service: new ConsoleSearchService({ access, query }) };
}

describe("ConsoleSearchService", () => {
  it("finds orders, people and codes and says where each opens", async () => {
    const { service } = world();

    const result = await service.search(admin, "  reyes ");
    if (!result.ok) throw result.error;

    expect(result.value.map((hit) => [hit.kind, hit.title, hit.href])).toEqual([
      ["person", "Paolo Reyes", "/admin/riders"],
      ["person", "Ana Reyes", "/admin/staff"],
      ["promo", "REYES10", "/admin/promos"],
    ]);
  });

  it("opens an order at its page", async () => {
    const { service } = world();

    const result = await service.search(admin, "KG-20418");

    expect(result.ok && result.value).toEqual([
      expect.objectContaining({ kind: "order", href: "/admin/orders/o1" }),
    ]);
  });

  it("keeps a coordinator to their zones, without staff or promo codes", async () => {
    const { service } = world();

    const orders = await service.search(coordinator, "KG-");
    const people = await service.search(coordinator, "reyes");

    expect(orders.ok && orders.value.map((hit) => hit.id)).toEqual(["o1"]);
    expect(people.ok && people.value.map((hit) => hit.id)).toEqual(["r1"]);
  });

  it("caps each kind so one busy kind cannot crowd out the rest", async () => {
    const { query, service } = world();
    for (let i = 0; i < 9; i += 1)
      query.records.push({
        kind: "order",
        id: `x${String(i)}`,
        title: `KG-9${String(i)}`,
        detail: "Makati City",
        zoneId: "makati",
      });

    const result = await service.search(admin, "KG-9");

    expect(result.ok && result.value).toHaveLength(SEARCH_LIMIT_PER_KIND);
  });

  it("refuses people who may not open the console", async () => {
    const { service } = world();
    expect((await service.search(null, "KG")).ok).toBe(false);
    expect((await service.search(sessionUser("c", [{ role: "customer" }]), "KG")).ok).toBe(false);
  });
});
