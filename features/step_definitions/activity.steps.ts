import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import { formatPeso } from "@klikgo/core";
// Test-only reader for the PDFs our renderer writes (no package export needed for one helper).
import { pdfText } from "../../packages/adapters/src/statements/pdf-text";
import { ApiClient, type ApiResponse } from "../support/api-client";
import { BASE_URL, type KlikWorld, type RetentionCustomer } from "../support/world";

interface InboxPage {
  readonly entries: readonly { readonly id: string; readonly read: boolean }[];
  readonly unread: number;
}

interface History {
  readonly items: readonly {
    readonly kind: string;
    readonly orderId: string;
    readonly orderCode: string;
    readonly amountCentavos: number;
    readonly state: string;
  }[];
  readonly months: readonly {
    readonly month: string;
    readonly spentCentavos: number;
    readonly refundedCentavos: number;
    readonly savedCentavos: number;
    readonly tipsCentavos: number;
    readonly orders: number;
  }[];
}

/** The statement each scenario last downloaded, and the month it was for. */
const statements = new WeakMap<KlikWorld, { month: string; response: ApiResponse }>();

/** Pesos as the statement PDF prints them (its font has no ₱). */
function pdfPesos(centavos: number): string {
  return formatPeso(centavos).replace("₱", "PHP ");
}

async function thisMonth(world: KlikWorld, name: string): Promise<History["months"][number]> {
  const history = data<History>(
    await customer(world, name).client.request("GET", "/api/transactions"),
  );
  const month = history.months.at(-1);
  assert.ok(month, "No months on the Transactions screen");
  return month;
}

function lastStatement(world: KlikWorld): { month: string; response: ApiResponse } {
  const found = statements.get(world);
  assert.ok(found, "No statement downloaded in this scenario");
  return found;
}

async function deliveredOrderCode(world: KlikWorld, name: string): Promise<string> {
  const orderId = world.retention.orders.get(name);
  assert.ok(orderId, `No order for ${name}`);
  const history = data<History>(
    await customer(world, name).client.request("GET", "/api/transactions"),
  );
  const payment = history.items.find((item) => item.orderId === orderId);
  assert.ok(payment, "The delivered order is not in Transactions");
  return payment.orderCode;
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

When("{string} downloads this month's statement", async function (this: KlikWorld, name: string) {
  const { month } = await thisMonth(this, name);
  const response = await customer(this, name).client.request(
    "GET",
    `/api/transactions/statements/${month}`,
  );
  statements.set(this, { month, response });
});

Then("the statement is a PDF named for this month", function (this: KlikWorld) {
  const { month, response } = lastStatement(this);
  assert.equal(response.status, 200, response.bodyText.slice(0, 200));
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(
    response.headers.get("content-disposition"),
    `attachment; filename="klikgo-statement-${month}.pdf"`,
  );
  assert.equal(Buffer.from(response.bytes.subarray(0, 5)).toString("latin1"), "%PDF-");
});

Then(
  "the statement's totals match {string}'s Transactions screen for this month",
  async function (this: KlikWorld, name: string) {
    const totals = await thisMonth(this, name);
    const text = pdfText(lastStatement(this).response.bytes);
    assert.ok(totals.spentCentavos > 0, "Expected spending this month");
    const orders = `${String(totals.orders)} ${totals.orders === 1 ? "order" : "orders"}`;
    assert.ok(text.includes(`Paid (${orders}, tips included)`), text);
    for (const amount of [
      totals.spentCentavos,
      totals.tipsCentavos,
      totals.refundedCentavos,
      totals.savedCentavos,
      totals.spentCentavos - totals.refundedCentavos,
    ]) {
      assert.ok(text.includes(pdfPesos(amount)), `${pdfPesos(amount)} not in the statement`);
    }
  },
);

Then(
  "the statement lists {string}'s delivered order",
  async function (this: KlikWorld, name: string) {
    const code = await deliveredOrderCode(this, name);
    assert.ok(pdfText(lastStatement(this).response.bytes).includes(code));
  },
);

Then(
  "the statement does not list {string}'s delivered order",
  async function (this: KlikWorld, name: string) {
    const { response } = lastStatement(this);
    assert.equal(response.status, 200, response.bodyText.slice(0, 200));
    const code = await deliveredOrderCode(this, name);
    const text = pdfText(response.bytes);
    assert.ok(text.includes("No transactions this month."), text);
    assert.ok(!text.includes(code), "Another customer's order is on the statement");
  },
);

Then(
  "a guest asking for this month's statement is asked to sign in",
  async function (this: KlikWorld) {
    const { month } = lastStatement(this);
    const response = await new ApiClient(BASE_URL).request(
      "GET",
      `/api/transactions/statements/${month}`,
    );
    assert.equal(response.status, 401, response.bodyText);
  },
);
