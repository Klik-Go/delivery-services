import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Given, Then, When } from "@cucumber/cucumber";
import { DbFixtures, offsetLatLng } from "@klikgo/db/testing";
import type { ApiClient, ApiResponse } from "../support/api-client";
import { signedInStaff } from "../support/staff-session";
import type { KlikWorld } from "../support/world";

/** Phase 15.1: the merchant store picker. Stores get a unique suffix so reruns never collide. */
interface PickerScenario {
  stores: Map<string, { id: string; name: string }>;
  order?: string;
  staff?: ApiClient;
  list?: ApiResponse;
  page?: ApiResponse;
}

/** Kape't Tinapay and Liza from supabase/seed.sql. */
const SEEDED_STORE = "5eed0000-0000-4000-8000-000000000102";
const SEEDED_CUSTOMER = "5eed0000-0000-4000-8000-0000000000e3";

const scenarios = new WeakMap<KlikWorld, PickerScenario>();

function picker(world: KlikWorld): PickerScenario {
  let scenario = scenarios.get(world);
  if (!scenario) {
    scenario = { stores: new Map() };
    scenarios.set(world, scenario);
  }
  return scenario;
}

/** A store this scenario created, by its short name (also used by owner-sales.steps.ts). */
export function pickerStore(world: KlikWorld, name: string): { id: string; name: string } {
  return store(world, name);
}

/** The staff member this scenario signed in. */
export function pickerStaff(world: KlikWorld): ApiClient {
  const staff = picker(world).staff;
  assert.ok(staff, "No staff member signed in");
  return staff;
}

function store(world: KlikWorld, name: string): { id: string; name: string } {
  const found = picker(world).stores.get(name);
  assert.ok(found, `No store "${name}" in this scenario`);
  return found;
}

interface ListedStore {
  merchantId: string;
  name: string;
  waitingCount: number;
}

function listed(response: ApiResponse | undefined): {
  stores: ListedStore[];
  totalWaiting: number;
} {
  assert.ok(response, "Nobody opened the store list yet");
  assert.equal(response.status, 200, response.bodyText);
  return (response.json as { data: { stores: ListedStore[]; totalWaiting: number } }).data;
}

Given(
  "an owner of the stores {string} and {string} signed in with their authenticator app",
  async function (this: KlikWorld, first: string, second: string) {
    const fx = new DbFixtures(await this.db.client());
    const zone = this.data.zone();
    const suffix = randomUUID().slice(0, 6);
    // merchants.owner_id needs an account: a seeded owner holds it (an account created here would
    // outlive the scenario). The signed-in owner gets merchant_owner on both stores.
    const [seeded] = await this.db.query<{ owner_id: string }>(
      `select owner_id from public.merchants where id = $1`,
      [SEEDED_STORE],
    );
    assert.ok(seeded, "The seed has no stores. Run `pnpm db:reset`.");
    const holder = seeded.owner_id;
    for (const name of [first, second]) {
      const realName = `${name} ${suffix}`;
      const id = await fx.merchant({
        zoneId: zone.id,
        ownerId: holder,
        name: realName,
        location: zone.centre,
      });
      picker(this).stores.set(name, { id, name: realName });
      // Keep these test stores out of the customer feed once the scenario is done.
      this.merchant.cleanups.push(async () => {
        await this.db.query(
          `update public.merchants set is_open = false, status = 'pending' where id = $1`,
          [id],
        );
      });
    }
    const [a, b] = [store(this, first).id, store(this, second).id];
    const { userId } = await signedInStaff(this, "merchant_owner", { merchantId: a }, this.api);
    await fx.grantRole(userId, { role: "merchant_owner", merchantId: b });
  },
);

Given(
  "a customer has an order at {string} waiting to be accepted",
  async function (this: KlikWorld, name: string) {
    const fx = new DbFixtures(await this.db.client());
    picker(this).order = await fx.order({
      customerId: SEEDED_CUSTOMER,
      merchantId: store(this, name).id,
      zoneId: this.data.zone().id,
      dropoff: offsetLatLng(this.data.zone().centre, 400),
    });
  },
);

When(
  "the owner accepts that order with a {int} minute prep time",
  async function (this: KlikWorld, minutes: number) {
    const response = await this.api.post(`/api/orders/${picker(this).order ?? ""}/accept`, {
      prepMinutes: minutes,
    });
    assert.equal(response.status, 200, response.bodyText);
  },
);

When("the owner opens their store list", async function (this: KlikWorld) {
  picker(this).list = await this.api.request("GET", "/api/merchant/stores");
});

Then(
  "{string} comes first with {int} order(s) waiting",
  function (this: KlikWorld, name: string, count: number) {
    const first = listed(picker(this).list).stores[0];
    assert.equal(first?.merchantId, store(this, name).id);
    assert.equal(first.waitingCount, count);
  },
);

Then("{string} has no orders waiting", function (this: KlikWorld, name: string) {
  const row = listed(picker(this).list).stores.find((s) => s.merchantId === store(this, name).id);
  assert.equal(row?.waitingCount, 0);
});

Then(
  "{int} order(s) is/are waiting across their stores",
  function (this: KlikWorld, count: number) {
    assert.equal(listed(picker(this).list).totalWaiting, count);
  },
);

When("the owner opens the orders page of {string}", async function (this: KlikWorld, name: string) {
  const response = await this.api.request("GET", `/merchant/orders?store=${store(this, name).id}`);
  assert.equal(response.status, 200, response.bodyText.slice(0, 200));
});

When(
  "the owner opens the merchant dashboard without naming a store",
  async function (this: KlikWorld) {
    picker(this).page = await this.api.request("GET", "/merchant");
  },
);

Then("the dashboard shows {string}", function (this: KlikWorld, name: string) {
  const page = picker(this).page;
  assert.ok(page, "The dashboard was not opened");
  assert.equal(page.status, 200);
  const title = /<h1[^>]*>([^<]*)<\/h1>/.exec(page.bodyText)?.[1];
  assert.equal(title?.replace("&#x27;", "'"), store(this, name).name);
});

Given(
  "a staff member of their store {string} signed in with their authenticator app",
  async function (this: KlikWorld, name: string) {
    picker(this).staff = (
      await signedInStaff(this, "merchant_staff", { merchantId: store(this, name).id })
    ).client;
  },
);

When("the staff member opens their store list", async function (this: KlikWorld) {
  const staff = picker(this).staff;
  assert.ok(staff, "No staff member signed in");
  picker(this).list = await staff.request("GET", "/api/merchant/stores");
});

Then("the staff member sees only {string}", function (this: KlikWorld, name: string) {
  assert.deepEqual(
    listed(picker(this).list).stores.map((s) => s.merchantId),
    [store(this, name).id],
  );
});
