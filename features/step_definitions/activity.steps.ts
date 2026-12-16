import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import type { ApiResponse } from "../support/api-client";
import type { KlikWorld, RetentionCustomer } from "../support/world";

interface InboxPage {
  readonly entries: readonly { readonly id: string; readonly read: boolean }[];
  readonly unread: number;
}

interface History {
  readonly items: readonly {
    readonly kind: string;
    readonly orderId: string;
    readonly amountCentavos: number;
    readonly state: string;
  }[];
  readonly months: readonly { readonly month: string }[];
}

function data<T>(response: ApiResponse): T {
  const json = response.json as { data?: T } | undefined;
  assert.ok(json?.data !== undefined, `No data (${String(response.status)}): ${response.bodyText}`);
  return json.data;
}

function customer(world: KlikWorld, name: string): RetentionCustomer {
  const found = world.retention.customers.get(name);
  assert.ok(found, `No customer ${name} in this scenario`);
  return found;
}

async function addUpdates(world: KlikWorld, name: string, count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await world.db.query(
      `insert into public.notifications (user_id, channel, template, payload, status, sent_at)
       values ($1, 'in_app', 'order_preparing', '{"code":"KG-TEST01","store":"Kape''t Tinapay"}', 'sent', now())`,
      [customer(world, name).userId],
    );
  }
}

Given(
  "{string} has {int} unread order update(s)",
  async function (this: KlikWorld, name: string, count: number) {
    await addUpdates(this, name, count);
  },
);

Then(
  "{string}'s inbox shows {int} update(s) with {int} unread",
  async function (this: KlikWorld, name: string, total: number, unread: number) {
    const page = data<InboxPage>(
      await customer(this, name).client.request("GET", "/api/notifications"),
    );
    assert.equal(page.entries.length, total);
    assert.equal(page.unread, unread);
    assert.equal(page.entries.filter((entry) => !entry.read).length, unread);
  },
);

When("{string} marks every update as read", async function (this: KlikWorld, name: string) {
  const response = await customer(this, name).client.post("/api/notifications/read", { all: true });
  assert.equal(response.status, 200, response.bodyText);
});

Then(
  "{string}'s transactions list a completed payment of {int} centavos for that order",
  async function (this: KlikWorld, name: string, amount: number) {
    const orderId = this.retention.orders.get(name);
    assert.ok(orderId, `No order for ${name}`);
    const history = data<History>(
      await customer(this, name).client.request("GET", "/api/transactions"),
    );
    const payment = history.items.find(
      (item) => item.kind === "payment" && item.orderId === orderId,
    );
    assert.ok(payment, "No payment for the delivered order");
    assert.equal(payment.amountCentavos, amount);
    // Cash is paid to the rider at the door, so a delivered cash order is a completed payment.
    assert.equal(payment.state, "done");
    assert.ok(Number.isInteger(payment.amountCentavos));
  },
);

Then("{string}'s refunds list is empty", async function (this: KlikWorld, name: string) {
  const history = data<History>(
    await customer(this, name).client.request("GET", "/api/transactions?filter=refunds"),
  );
  assert.deepEqual(history.items, []);
});

Then(
  "{string}'s spending covers the last {int} months",
  async function (this: KlikWorld, name: string, months: number) {
    const history = data<History>(
      await customer(this, name).client.request("GET", "/api/transactions"),
    );
    assert.equal(history.months.length, months);
  },
);
