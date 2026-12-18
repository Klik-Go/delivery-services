import assert from "node:assert/strict";
import { Then, When } from "@cucumber/cucumber";
import type { ApiClient, ApiResponse } from "../support/api-client";
import type { KlikWorld } from "../support/world";

interface SentMessage {
  readonly id: string;
  readonly code: string;
}

interface FormView {
  readonly messages: readonly { readonly code: string; readonly status: string }[];
}

interface InboxEntry {
  readonly code: string;
  readonly customerPhone: string | null;
  readonly orderCode: string | null;
  readonly sheetCopy: string;
}

/** The last message each scenario sent, by world. */
const lastSent = new WeakMap<KlikWorld, SentMessage>();

function data<T>(response: ApiResponse): T {
  const json = response.json as { data?: T } | undefined;
  assert.ok(json?.data !== undefined, `No data (${String(response.status)}): ${response.bodyText}`);
  return json.data;
}

function sent(world: KlikWorld): SentMessage {
  const message = lastSent.get(world);
  assert.ok(message, "No support message sent in this scenario");
  return message;
}

function coordinator(world: KlikWorld): ApiClient {
  assert.ok(world.ops.coordinator, "No coordinator signed in");
  return world.ops.coordinator.client;
}

async function send(world: KlikWorld, body: Record<string, unknown>): Promise<ApiResponse> {
  const response = await world.api.post("/api/support/messages", body);
  world.lastResponse = response;
  if (response.status === 201) lastSent.set(world, data<SentMessage>(response));
  return response;
}

When(
  "the customer asks support about the order {string}",
  async function (this: KlikWorld, text: string) {
    assert.ok(this.checkout.orderId, "No order in this scenario");
    const response = await send(this, {
      orderId: this.checkout.orderId,
      topic: "order_problem",
      body: text,
    });
    assert.equal(response.status, 201, response.bodyText);
  },
);

When(
  "the customer asks support in general {string}",
  async function (this: KlikWorld, text: string) {
    await send(this, { topic: "other", body: text });
  },
);

When(
  "the customer sends {int} general messages to support",
  async function (this: KlikWorld, count: number) {
    for (let index = 1; index <= count; index++) {
      const response = await send(this, { topic: "account", body: `Question number ${index}` });
      assert.equal(response.status, 201, response.bodyText);
    }
  },
);

Then(
  "the customer's Get help form shows the message as {string}",
  async function (this: KlikWorld, status: string) {
    const form = data<FormView>(await this.api.request("GET", "/api/support/messages"));
    const mine = form.messages.find((m) => m.code === sent(this).code);
    assert.ok(mine, JSON.stringify(form.messages));
    assert.equal(mine.status, status);
  },
);

async function inbox(world: KlikWorld, status = "open"): Promise<InboxEntry[]> {
  return data<InboxEntry[]>(
    await coordinator(world).request("GET", `/api/admin/support?status=${status}`),
  );
}

Then(
  "the coordinator's support inbox shows the message with the customer's number",
  async function (this: KlikWorld) {
    const entry = (await inbox(this)).find((e) => e.code === sent(this).code);
    assert.ok(entry, "The message is not in the coordinator's inbox");
    assert.match(entry.customerPhone ?? "", /^\+639\d{9}$/);
    assert.match(entry.orderCode ?? "", /^KG-/);
  },
);

Then("the coordinator's support inbox does not show the message", async function (this: KlikWorld) {
  const codes = (await inbox(this)).map((e) => e.code);
  assert.ok(!codes.includes(sent(this).code), JSON.stringify(codes));
});

Then(
  "the message is not in a Google Sheet because none is set up",
  async function (this: KlikWorld) {
    const entry = (await inbox(this)).find((e) => e.code === sent(this).code);
    assert.equal(entry?.sheetCopy, "off");
  },
);

When(
  "the coordinator marks the support message done with {string}",
  async function (this: KlikWorld, note: string) {
    const response = await coordinator(this).post(`/api/admin/support/${sent(this).id}/resolve`, {
      resolution: note,
    });
    assert.equal(response.status, 200, response.bodyText);
  },
);
