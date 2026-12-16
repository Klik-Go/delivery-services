import assert from "node:assert/strict";
import { After, Then, When } from "@cucumber/cucumber";
import type { ApiClient } from "../support/api-client";
import type { KlikWorld } from "../support/world";

interface OrderRowWire {
  code: string;
  zoneName: string;
  merchantName: string;
}

interface AdjustmentRowWire {
  kind: "adjustment" | "order";
  id: string;
  partyName: string;
  amountCentavos: number;
  reversesReference: string | null;
  reversedByReference: string | null;
}

interface MerchantRowWire {
  name: string;
  phone: string | null;
}

interface PageWire<Row> {
  rows: Row[];
}

After(async function (this: KlikWorld) {
  for (const cleanup of this.consoleRecords.cleanups.splice(0)) await cleanup();
});

function staff(world: KlikWorld, who: string): ApiClient {
  const person = who === "admin" ? world.ops.admin : world.ops.coordinator;
  assert.ok(person, `No ${who} is signed in`);
  return person.client;
}

function page<Row>(world: KlikWorld): Row[] {
  const response = world.response();
  assert.equal(response.status, 200, response.bodyText);
  return (response.json as { data: PageWire<Row> }).data.rows;
}

async function orderCode(world: KlikWorld): Promise<string> {
  assert.ok(world.checkout.orderId, "No order in this scenario");
  const rows = await world.db.query<{ code: string }>(
    "select code from public.orders where id = $1",
    [world.checkout.orderId],
  );
  const code = rows[0]?.code;
  assert.ok(code, "The order has no code");
  return code;
}

async function storeId(world: KlikWorld, name: string): Promise<string> {
  const [row] = await world.db.query<{ id: string }>(
    "select id from public.merchants where name = $1",
    [name],
  );
  assert.ok(row, `No store ${name}`);
  return row.id;
}

/** "₱150.00" → 15000. */
function centavos(pesos: string): number {
  return Math.round(Number(pesos.replace(/[₱,]/g, "")) * 100);
}

When(
  /^the (admin|coordinator) searches the Orders list for the order's code$/,
  async function (this: KlikWorld, who: string) {
    const code = await orderCode(this);
    this.lastResponse = await staff(this, who).request(
      "GET",
      `/api/admin/console/orders?tab=all&q=${encodeURIComponent(code)}`,
    );
  },
);

Then(
  "the Orders list shows the order in {string} for {string}",
  async function (this: KlikWorld, zone: string, store: string) {
    const code = await orderCode(this);
    const row = page<OrderRowWire>(this).find((r) => r.code === code);
    assert.ok(row, `The order ${code} is not listed`);
    assert.equal(row.zoneName, zone);
    assert.equal(row.merchantName, store);
  },
);

Then("the Orders list is empty", function (this: KlikWorld) {
  assert.deepEqual(page<OrderRowWire>(this), []);
});

When("the admin downloads the Orders list", async function (this: KlikWorld) {
  this.lastResponse = await staff(this, "admin").request(
    "GET",
    "/api/admin/console/orders/export?tab=all",
  );
});

Then("the download is a CSV named for today's Manila date", function (this: KlikWorld) {
  const response = this.response();
  assert.equal(response.status, 200, response.bodyText);
  assert.match(response.headers.get("content-type") ?? "", /text\/csv/);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  assert.match(
    response.headers.get("content-disposition") ?? "",
    new RegExp(`klikgo-orders-${today}\\.csv`),
  );
});

When(
  /^the admin credits "([^"]+)" (₱[\d,.]+) because "([^"]+)"$/,
  async function (this: KlikWorld, store: string, amount: string, reason: string) {
    this.lastResponse = await staff(this, "admin").post("/api/admin/sales/adjustments", {
      partyType: "merchant",
      partyId: await storeId(this, store),
      direction: "credit",
      amountCentavos: centavos(amount),
      reason,
    });
    assert.equal(this.lastResponse.status, 201, this.lastResponse.bodyText);
    this.consoleRecords.adjustmentId = (this.lastResponse.json as { data: { id: string } }).data.id;
  },
);

async function adjustments(world: KlikWorld): Promise<AdjustmentRowWire[]> {
  world.lastResponse = await staff(world, "admin").request(
    "GET",
    "/api/admin/console/sales?tab=adjustments",
  );
  return page<AdjustmentRowWire>(world);
}

Then(
  /^the Sales adjustments list shows a (₱[\d,.]+) credit to "([^"]+)"$/,
  async function (this: KlikWorld, amount: string, store: string) {
    const row = (await adjustments(this)).find((r) => r.id === this.consoleRecords.adjustmentId);
    assert.ok(row, "The adjustment is not listed");
    assert.equal(row.partyName, store);
    assert.equal(row.amountCentavos, centavos(amount));
    assert.equal(row.reversedByReference, null);
  },
);

When(
  "the admin reverses the adjustment because {string}",
  async function (this: KlikWorld, reason: string) {
    const id = this.consoleRecords.adjustmentId;
    assert.ok(id, "No adjustment in this scenario");
    this.lastResponse = await staff(this, "admin").post(
      `/api/admin/sales/adjustments/${id}/reverse`,
      { reason },
    );
    assert.ok([200, 201].includes(this.lastResponse.status), this.lastResponse.bodyText);
  },
);

Then("the Sales adjustments list shows the credit as reversed", async function (this: KlikWorld) {
  const rows = await adjustments(this);
  const credit = rows.find((r) => r.id === this.consoleRecords.adjustmentId);
  assert.ok(credit?.reversedByReference, "The credit is not marked reversed");
  const reversal = rows.find((r) => r.reversesReference !== null && r.id !== credit.id);
  assert.ok(reversal, "No reversal is listed");
  assert.equal(reversal.amountCentavos, -credit.amountCentavos);
});

When(
  /^the (admin|coordinator) opens the (Sales|Payouts) list$/,
  async function (this: KlikWorld, who: string, list: string) {
    this.lastResponse = await staff(this, who).request(
      "GET",
      `/api/admin/console/${list.toLowerCase()}`,
    );
  },
);

When(
  /^the (admin|coordinator) changes the phone of "([^"]+)" to "([^"]+)" because "([^"]+)"$/,
  async function (this: KlikWorld, who: string, store: string, phone: string, reason: string) {
    const id = await storeId(this, store);
    if (who === "admin") {
      const [before] = await this.db.query<{ phone: string | null }>(
        "select phone from public.merchants where id = $1",
        [id],
      );
      this.consoleRecords.cleanups.push(async () => {
        await this.db.query("update public.merchants set phone = $2 where id = $1", [
          id,
          before?.phone ?? null,
        ]);
      });
    }
    this.lastResponse = await staff(this, who).request("PATCH", `/api/admin/stores/${id}`, {
      json: { phone, reason },
    });
  },
);

Then(
  "the Merchants list shows {string} with the phone {string}",
  async function (this: KlikWorld, store: string, phone: string) {
    assert.equal(this.response().status, 200, this.response().bodyText);
    this.lastResponse = await staff(this, "admin").request(
      "GET",
      `/api/admin/console/merchants?tab=all&q=${encodeURIComponent(store)}`,
    );
    const row = page<MerchantRowWire>(this).find((r) => r.name === store);
    assert.ok(row, `${store} is not listed`);
    assert.equal(row.phone, phone);
  },
);
