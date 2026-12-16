import assert from "node:assert/strict";
import { Then, When } from "@cucumber/cucumber";
import type { ApiClient } from "../support/api-client";
import type { KlikWorld } from "../support/world";

interface OverviewWire {
  liveOrders: number;
  orders: { value: number; changeBps: number | null };
  gross: { value: number; changeBps: number | null };
  recentOrders: { id: string; code: string; zoneName: string }[];
  attention: { kind: string }[];
}

interface SearchHitWire {
  kind: string;
  id: string;
  title: string;
  href: string;
}

function data<T>(world: KlikWorld): T {
  const response = world.response();
  assert.equal(response.status, 200, response.bodyText);
  return (response.json as { data: T }).data;
}

function staff(world: KlikWorld, who: string): ApiClient {
  const person = who === "admin" ? world.ops.admin : world.ops.coordinator;
  assert.ok(person, `No ${who} is signed in`);
  return person.client;
}

function orderId(world: KlikWorld): string {
  assert.ok(world.checkout.orderId, "No order in this scenario");
  return world.checkout.orderId;
}

async function orderCode(world: KlikWorld): Promise<string> {
  const rows = await world.db.query<{ code: string }>(
    `select code from public.orders where id = $1`,
    [orderId(world)],
  );
  const code = rows[0]?.code;
  assert.ok(code, "The order has no code");
  return code;
}

When(
  /^the (admin|coordinator) opens the console overview$/,
  async function (this: KlikWorld, who: string) {
    this.lastResponse = await staff(this, who).request("GET", "/api/admin/overview");
  },
);

When("the customer asks for the console overview", async function (this: KlikWorld) {
  this.lastResponse = await this.api.request("GET", "/api/admin/overview");
});

Then(
  "the overview lists the order among the live orders in {string}",
  function (this: KlikWorld, zone: string) {
    const overview = data<OverviewWire>(this);
    const order = overview.recentOrders.find((o) => o.id === orderId(this));
    assert.ok(order, "The order is not among the newest live orders");
    assert.equal(order.zoneName, zone);
  },
);

Then(
  "the overview counts at least {int} live order and {int} order today",
  function (this: KlikWorld, live: number, today: number) {
    const overview = data<OverviewWire>(this);
    assert.ok(overview.liveOrders >= live, `live orders: ${String(overview.liveOrders)}`);
    assert.ok(overview.orders.value >= today, `orders today: ${String(overview.orders.value)}`);
    assert.ok(overview.gross.value > 0, "today's gross sales should include the order");
  },
);

Then("the overview compares today with the same weekday last week", function (this: KlikWorld) {
  const overview = data<OverviewWire>(this);
  // Either a change in basis points, or null when last week had nothing to compare with.
  for (const metric of [overview.orders, overview.gross])
    assert.ok(metric.changeBps === null || Number.isInteger(metric.changeBps));
});

Then("the overview does not list the order", function (this: KlikWorld) {
  const overview = data<OverviewWire>(this);
  assert.ok(!overview.recentOrders.some((o) => o.id === orderId(this)));
});

Then("the overview shows no platform-wide items", function (this: KlikWorld) {
  const kinds = data<OverviewWire>(this).attention.map((item) => item.kind);
  assert.ok(!kinds.includes("payouts_failed"), "payouts are for admins");
  assert.ok(!kinds.includes("promo_near_limit"), "promo codes are for admins");
});

When("the coordinator searches the console for the order's code", async function (this: KlikWorld) {
  const code = await orderCode(this);
  this.lastResponse = await staff(this, "coordinator").request(
    "GET",
    `/api/admin/search?q=${encodeURIComponent(code)}`,
  );
});

Then("the search opens the order's page", function (this: KlikWorld) {
  const hits = data<SearchHitWire[]>(this);
  const hit = hits.find((h) => h.kind === "order" && h.id === orderId(this));
  assert.ok(hit, "The order is not in the results");
  assert.equal(hit.href, `/admin/orders/${orderId(this)}`);
});

Then("the search finds nothing", function (this: KlikWorld) {
  assert.deepEqual(data<SearchHitWire[]>(this), []);
});
