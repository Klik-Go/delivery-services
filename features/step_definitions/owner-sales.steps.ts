import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Given, Then, When } from "@cucumber/cucumber";
import { DbFixtures, offsetLatLng } from "@klikgo/db/testing";
import type { ApiResponse } from "../support/api-client";
import type { KlikWorld } from "../support/world";
import { pickerStore, pickerStaff } from "./store-picker.steps";

/** Phase 15.2: the owner's sales page. Stores and the owner come from store-picker.steps.ts. */
interface SalesScenario {
  order?: { id: string; code: string };
  response?: ApiResponse;
}

/** Liza and Rico from supabase/seed.sql. */
const SEEDED_CUSTOMER = "5eed0000-0000-4000-8000-0000000000e3";
const SEEDED_RIDER = "5eed0000-0000-4000-8000-000000000201";

const scenarios = new WeakMap<KlikWorld, SalesScenario>();

function sales(world: KlikWorld): SalesScenario {
  let scenario = scenarios.get(world);
  if (!scenario) {
    scenario = {};
    scenarios.set(world, scenario);
  }
  return scenario;
}

interface SalesData {
  current: {
    money: { grossCentavos: number; orders: number; commissionCentavos: number };
    netCentavos: number;
    outcomes: { missed: number; lostCentavos: number };
  };
  items: { name: string }[];
}

function data(world: KlikWorld): SalesData {
  const response = sales(world).response;
  assert.ok(response, "Nobody opened the sales yet");
  assert.equal(response.status, 200, response.bodyText);
  return (response.json as { data: SalesData }).data;
}

const peso = (amount: string): number => Number(amount.replace(/[₱,]/g, "")) * 100;

async function placedToday(world: KlikWorld, name: string): Promise<{ id: string; code: string }> {
  const fx = new DbFixtures(await world.db.client());
  const id = await fx.order({
    customerId: SEEDED_CUSTOMER,
    merchantId: pickerStore(world, name).id,
    zoneId: world.data.zone().id,
    dropoff: offsetLatLng(world.data.zone().centre, 400),
  });
  await world.db.query(
    `insert into public.order_items (order_id, name_snapshot, unit_price_centavos, quantity, line_total_centavos)
     values ($1, 'Tapsilog', 10000, 2, 20000)`,
    [id],
  );
  const [row] = await world.db.query<{ code: string }>(
    `select code from public.orders where id = $1`,
    [id],
  );
  return { id, code: row?.code ?? "" };
}

Given(
  "{string} delivered a ₱200 order today with a ₱40 Klik Go commission",
  async function (this: KlikWorld, name: string) {
    const fx = new DbFixtures(await this.db.client());
    const order = await placedToday(this, name);
    for (const status of ["accepted", "preparing", "ready"] as const)
      await fx.setStatus(order.id, status);
    await this.db.query(
      `update public.orders set rider_id = $2, rider_earnings_centavos = 3500 where id = $1`,
      [order.id, SEEDED_RIDER],
    );
    for (const status of ["picked_up", "delivered"] as const) await fx.setStatus(order.id, status);
    // What LedgerService books on delivery: the store's ₱160, the rider's ₱35, Klik Go's ₱44.
    const txn = randomUUID();
    await this.db.query("begin");
    try {
      for (const [account, party, partyId, debit, credit] of [
        ["rider_cash_on_hand", "rider", SEEDED_RIDER, 23900, 0],
        ["merchant_payable", "merchant", pickerStore(this, name).id, 0, 16000],
        ["rider_payable", "rider", SEEDED_RIDER, 0, 3500],
        ["platform_revenue", "platform", null, 0, 4400],
      ] as const) {
        await this.db.query(
          `insert into public.ledger_entries (txn_id, account, party_type, party_id, debit_centavos, credit_centavos, order_id, memo)
           values ($1, $2::public.ledger_account, $3::public.ledger_party, $4, $5, $6, $7, 'scenario')`,
          [txn, account, party, partyId, debit, credit, order.id],
        );
      }
      await this.db.query("commit");
    } catch (error) {
      await this.db.query("rollback");
      throw error;
    }
    sales(this).order = order;
  },
);

Given(
  "{string} missed a ₱200 order today because nobody confirmed it",
  async function (this: KlikWorld, name: string) {
    const order = await placedToday(this, name);
    await this.db.query(
      `update public.orders set status = 'cancelled', cancel_reason = 'merchant_timeout' where id = $1`,
      [order.id],
    );
  },
);

When("the owner opens their sales for today", async function (this: KlikWorld) {
  sales(this).response = await this.api.request("GET", "/api/merchant/sales?period=today");
});

When("the owner opens today's sales of {string}", async function (this: KlikWorld, name: string) {
  sales(this).response = await this.api.request(
    "GET",
    `/api/merchant/sales?period=today&store=${pickerStore(this, name).id}`,
  );
});

Then(
  "their sales are {word} from {int} delivered order(s)",
  function (this: KlikWorld, amount: string, orders: number) {
    const money = data(this).current.money;
    assert.equal(money.grossCentavos, peso(amount));
    assert.equal(money.orders, orders);
  },
);

Then(
  "Klik Go's commission is {word} and they earn {word}",
  function (this: KlikWorld, commission: string, earned: string) {
    const d = data(this);
    assert.equal(d.current.money.commissionCentavos, peso(commission));
    assert.equal(d.current.netCentavos, peso(earned));
  },
);

Then("the best seller is {string}", function (this: KlikWorld, item: string) {
  assert.equal(data(this).items[0]?.name, item);
});

Then(
  "{int} order(s) was/were missed and {word} in sales was lost",
  function (this: KlikWorld, missed: number, amount: string) {
    const outcomes = data(this).current.outcomes;
    assert.equal(outcomes.missed, missed);
    assert.equal(outcomes.lostCentavos, peso(amount));
  },
);

When("the owner downloads today's sales as a spreadsheet", async function (this: KlikWorld) {
  sales(this).response = await this.api.request("GET", "/api/merchant/sales/export?period=today");
});

Then(
  "the spreadsheet lists that order with {word} earned",
  function (this: KlikWorld, amount: string) {
    const response = sales(this).response;
    assert.ok(response);
    assert.equal(response.status, 200, response.bodyText);
    const line = response.bodyText
      .split("\n")
      .find((l) => l.includes(sales(this).order?.code ?? "?"));
    assert.ok(line, `The order is not in the CSV:\n${response.bodyText}`);
    assert.ok(line.trimEnd().endsWith((peso(amount) / 100).toFixed(2)), line);
  },
);

Then("the spreadsheet has no customer phone number", function (this: KlikWorld) {
  assert.doesNotMatch(sales(this).response?.bodyText ?? "", /\+63\d{9,}/);
});

When("the staff member opens the sales", async function (this: KlikWorld) {
  sales(this).response = await pickerStaff(this).request("GET", "/api/merchant/sales");
});

Then("the staff member is told only the store owner sees sales", function (this: KlikWorld) {
  const response = sales(this).response;
  assert.equal(response?.status, 403);
});
