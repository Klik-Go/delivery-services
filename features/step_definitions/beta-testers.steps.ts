import assert from "node:assert/strict";
import { After, Given, Then, When } from "@cucumber/cucumber";
import { expect } from "@playwright/test";
import type { ApiClient } from "../support/api-client";
import type { KlikWorld } from "../support/world";

interface Tester {
  id: string;
  phone: string;
  note: string | null;
}
interface Overview {
  listOnly: boolean;
  testers: Tester[];
}

function admin(world: KlikWorld): ApiClient {
  assert.ok(world.ops.admin, "No admin signed in");
  return world.ops.admin.client;
}

async function overview(world: KlikWorld): Promise<Overview> {
  const response = await admin(world).request("GET", "/api/admin/beta-testers");
  assert.equal(response.status, 200, response.bodyText);
  return (response.json as { data: Overview }).data;
}

async function add(world: KlikWorld, phone: string, note?: string): Promise<void> {
  world.lastResponse = await admin(world).request("POST", "/api/admin/beta-testers", {
    json: note ? { phone, note } : { phone },
  });
  assert.equal(world.lastResponse.status, 201, world.lastResponse.bodyText);
}

async function switchOn(world: KlikWorld): Promise<void> {
  world.lastResponse = await admin(world).request("PUT", "/api/admin/beta-testers/switch", {
    json: { enabled: true },
  });
}

// Each scenario starts and ends with the switch off and no test numbers on the list. Switching
// off through the API also clears the server's cached switch, so later sign-in scenarios are
// not refused.
async function clearBetaList(world: KlikWorld): Promise<void> {
  await world.db.query(
    "delete from public.beta_testers where phone like '+63917555%' or phone like '+63895%'",
  );
  if (world.ops.admin) {
    await admin(world).request("PUT", "/api/admin/beta-testers/switch", {
      json: { enabled: false },
    });
  }
}

After({ tags: "@beta-testers" }, async function (this: KlikWorld) {
  await clearBetaList(this);
});

When(
  "the admin adds {string} to the beta list labelled {string}",
  async function (this: KlikWorld, phone: string, note: string) {
    await add(this, phone, note);
  },
);

Given(
  "the admin has added {string} to the beta list",
  async function (this: KlikWorld, phone: string) {
    await add(this, phone);
  },
);

Given(
  "the admin has added the customer's number to the beta list",
  async function (this: KlikWorld) {
    assert.ok(this.auth.phone, "No customer number in this scenario");
    await add(this, this.auth.phone);
  },
);

Given("the beta list is empty", async function (this: KlikWorld) {
  await this.db.query("update public.beta_testers set removed_at = now() where removed_at is null");
});

When("the admin switches on beta list only", async function (this: KlikWorld) {
  await switchOn(this);
});

Given("the admin has switched on beta list only", async function (this: KlikWorld) {
  await switchOn(this);
  assert.equal(this.response().status, 200, this.response().bodyText);
});

When(
  "the admin removes {string} from the beta list",
  async function (this: KlikWorld, phone: string) {
    const tester = (await overview(this)).testers.find((row) => row.phone === phone);
    assert.ok(tester, `${phone} is not on the beta list`);
    this.lastResponse = await admin(this).request("DELETE", `/api/admin/beta-testers/${tester.id}`);
    assert.equal(this.lastResponse.status, 200, this.lastResponse.bodyText);
  },
);

Then(
  "the beta list shows {string} labelled {string}",
  async function (this: KlikWorld, phone: string, note: string) {
    const tester = (await overview(this)).testers.find((row) => row.phone === phone);
    assert.equal(tester?.note, note);
  },
);

Then("the beta list does not show {string}", async function (this: KlikWorld, phone: string) {
  const phones = (await overview(this)).testers.map((row) => row.phone);
  assert.ok(!phones.includes(phone), `${phone} is still on the beta list`);
});

Then("they are told their number is not on the beta list", async function (this: KlikWorld) {
  const page = await this.page();
  await expect(page.getByText("isn't on the KlikGo beta list yet", { exact: false })).toBeVisible();
});
