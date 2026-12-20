import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import type { ApiClient, ApiResponse } from "../support/api-client";
import type { KlikWorld } from "../support/world";

interface Thread {
  readonly state: string;
  readonly messages: readonly {
    readonly body: string;
    readonly side: string;
    readonly mine: boolean;
  }[];
}

interface ChatList {
  readonly entries: readonly {
    readonly orderId: string;
    readonly channel: string;
    readonly unread: number;
  }[];
}

function data<T>(response: ApiResponse): T {
  const json = response.json as { data?: T } | undefined;
  assert.ok(json?.data !== undefined, `No data (${String(response.status)}): ${response.bodyText}`);
  return json.data;
}

function orderId(world: KlikWorld): string {
  assert.ok(world.checkout.orderId, "No order in this scenario");
  return world.checkout.orderId;
}

function owner(world: KlikWorld): ApiClient {
  assert.ok(world.checkout.ownerApi, "No store owner signed in");
  return world.checkout.ownerApi;
}

function rider(world: KlikWorld, name: string): ApiClient {
  const session = world.dispatch.riders.get(name);
  assert.ok(session, `${name} is not signed in`);
  return session.client;
}

const chatPath = (world: KlikWorld, channel: "store" | "rider"): string =>
  `/api/orders/${orderId(world)}/chats/${channel}`;

When("the customer messages the store {string}", async function (this: KlikWorld, text: string) {
  this.lastResponse = await this.api.post(chatPath(this, "store"), { body: text });
});

When("the customer messages their rider {string}", async function (this: KlikWorld, text: string) {
  this.lastResponse = await this.api.post(chatPath(this, "rider"), { body: text });
  assert.equal(this.lastResponse.status, 201, this.lastResponse.bodyText);
});

When("the owner replies {string}", async function (this: KlikWorld, text: string) {
  const response = await owner(this).post(chatPath(this, "store"), { body: text });
  assert.equal(response.status, 201, response.bodyText);
});

Then(
  "the store's chat for the order shows {string} from the customer",
  async function (this: KlikWorld, text: string) {
    assert.equal(this.response().status, 201, this.response().bodyText);
    const thread = data<Thread>(await owner(this).request("GET", chatPath(this, "store")));
    assert.ok(
      thread.messages.some((m) => m.body === text && m.side === "customer" && !m.mine),
      JSON.stringify(thread.messages),
    );
  },
);

Then(
  "{string} sees {string} from the customer",
  async function (this: KlikWorld, name: string, text: string) {
    const thread = data<Thread>(await rider(this, name).request("GET", chatPath(this, "rider")));
    assert.ok(
      thread.messages.some((m) => m.body === text && m.side === "customer"),
      JSON.stringify(thread.messages),
    );
  },
);

Then(
  "the customer sees their own message {string} in the rider chat",
  async function (this: KlikWorld, text: string) {
    const thread = data<Thread>(await this.api.request("GET", chatPath(this, "rider")));
    assert.ok(
      thread.messages.some((m) => m.body === text && m.mine),
      JSON.stringify(thread.messages),
    );
  },
);

Then("{string} cannot open the rider chat", async function (this: KlikWorld, name: string) {
  const response = await rider(this, name).request("GET", chatPath(this, "rider"));
  assert.equal(response.status, 404, response.bodyText);
});

Then("the owner cannot open the rider chat", async function (this: KlikWorld) {
  const response = await owner(this).request("GET", chatPath(this, "rider"));
  assert.equal(response.status, 404, response.bodyText);
});

Then(
  "the customer's Chats tab shows the store chat with {int} unread",
  async function (this: KlikWorld, unread: number) {
    const list = data<ChatList>(await this.api.request("GET", "/api/chats"));
    const entry = list.entries.find((e) => e.orderId === orderId(this) && e.channel === "store");
    assert.ok(entry, "The store chat is not in the Chats tab");
    assert.equal(entry.unread, unread);
  },
);

When("the customer opens the store chat", async function (this: KlikWorld) {
  const thread = await this.api.request("GET", chatPath(this, "store"));
  assert.equal(thread.status, 200, thread.bodyText);
  const read = await this.api.post(`${chatPath(this, "store")}/read`, {});
  assert.equal(read.status, 200, read.bodyText);
});

When("the customer calls their rider", async function (this: KlikWorld) {
  this.lastResponse = await this.api.post(`/api/orders/${orderId(this)}/call`, { to: "rider" });
});

Then("the call is recorded without a phone number", async function (this: KlikWorld) {
  const rows = await this.db.query<Record<string, unknown>>(
    `select * from public.call_requests where order_id = $1`,
    [orderId(this)],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.status, "unavailable");
  assert.doesNotMatch(JSON.stringify(rows), /\+?63\d{9,10}/);
});

Given("the order was delivered {int} hours ago", async function (this: KlikWorld, hours: number) {
  await this.db.query(
    `update public.orders set delivered_at = now() - make_interval(hours => $2) where id = $1`,
    [orderId(this), hours],
  );
});
