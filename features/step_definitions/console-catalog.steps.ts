import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Given, Then, When } from "@cucumber/cucumber";
import type { ApiClient } from "../support/api-client";
import type { KlikWorld } from "../support/world";

/*
 * Phase 14.2c: Product tags, Promo codes and Allowed areas through the console's BFF routes.
 * Every record a scenario makes is removed afterwards (the console-records After hook runs the
 * cleanups), so reruns start from the seed.
 */

interface TagRowWire {
  id: string;
  name: string;
  slug: string;
  archivedAt: string | null;
}

interface PromoRowWire {
  id: string;
  code: string;
  status: string;
}

interface AreaRowWire {
  id: string;
  name: string;
  status: string;
}

interface ActivityWire {
  action: string;
  reason: string | null;
}

function staff(world: KlikWorld, who: string): ApiClient {
  const person = who === "admin" ? world.ops.admin : world.ops.coordinator;
  assert.ok(person, `No ${who} is signed in`);
  return person.client;
}

function rows<Row>(world: KlikWorld): Row[] {
  const response = world.response();
  assert.equal(response.status, 200, response.bodyText);
  return (response.json as { data: { rows: Row[] } }).data.rows;
}

function data<T>(world: KlikWorld): T {
  const response = world.response();
  assert.equal(response.status, 200, response.bodyText);
  return (response.json as { data: T }).data;
}

// ---------------------------------------------------------------------------
// Product tags
// ---------------------------------------------------------------------------

async function removeTag(world: KlikWorld, name: string): Promise<void> {
  await world.db.query(
    "delete from public.menu_item_tags where tag_id in (select id from public.product_tags where name = $1)",
    [name],
  );
  await world.db.query("delete from public.product_tags where name = $1", [name]);
}

async function tagByName(world: KlikWorld, name: string, tab = "all"): Promise<TagRowWire> {
  world.lastResponse = await staff(world, "admin").request(
    "GET",
    `/api/admin/console/tags?tab=${tab}&q=${encodeURIComponent(name)}`,
  );
  const row = rows<TagRowWire>(world).find((tag) => tag.name === name);
  assert.ok(row, `The tag ${name} is not listed under ${tab}`);
  return row;
}

When(
  /^the admin adds the (cuisine|dietary|category|badge) tag "([^"]+)" in (\w+)$/,
  async function (this: KlikWorld, type: string, name: string, color: string) {
    if (!this.consoleCatalogTags.has(name)) {
      // A run that stopped half way may have left the tag behind.
      await removeTag(this, name);
      this.consoleCatalogTags.add(name);
      this.consoleRecords.cleanups.push(() => removeTag(this, name));
    }
    this.lastResponse = await staff(this, "admin").post("/api/admin/console/tags", {
      name,
      type,
      color,
    });
  },
);

Then(
  "the Product tags list shows {string} with the slug {string}",
  async function (this: KlikWorld, name: string, slug: string) {
    const tag = await tagByName(this, name);
    assert.equal(tag.slug, slug);
    assert.equal(tag.archivedAt, null);
  },
);

When(
  /^the admin (archives|restores) the tag "([^"]+)" because "([^"]+)"$/,
  async function (this: KlikWorld, verb: string, name: string, reason: string) {
    const tag = await tagByName(this, name, verb === "restores" ? "archived" : "all");
    this.lastResponse = await staff(this, "admin").post(
      `/api/admin/console/tags/${tag.id}/${verb === "archives" ? "archive" : "restore"}`,
      { reason },
    );
    assert.equal(this.lastResponse.status, 200, this.lastResponse.bodyText);
  },
);

Then(
  "the archived Product tags list shows {string}",
  async function (this: KlikWorld, name: string) {
    const tag = await tagByName(this, name, "archived");
    assert.ok(tag.archivedAt, `${name} is not archived`);
  },
);

When(
  /^the (admin|coordinator) opens the (Product tags|Promo codes|Allowed areas) list$/,
  async function (this: KlikWorld, who: string, list: string) {
    const path = { "Product tags": "tags", "Promo codes": "promos", "Allowed areas": "areas" }[
      list
    ];
    assert.ok(path, list);
    this.lastResponse = await staff(this, who).request("GET", `/api/admin/console/${path}`);
  },
);

// ---------------------------------------------------------------------------
// Promo codes
// ---------------------------------------------------------------------------

async function zoneIdNamed(world: KlikWorld, name: string): Promise<string> {
  const [row] = await world.db.query<{ id: string }>(
    "select id from public.zones where name = $1",
    [name],
  );
  assert.ok(row, `No zone ${name}`);
  return row.id;
}

function promo(world: KlikWorld): { id: string; code: string; startsAt: string } {
  assert.ok(world.consoleCatalogPromo, "No promo code in this scenario");
  return world.consoleCatalogPromo;
}

Given(
  /^the admin created a (₱[\d,.]+)-off promo code for (.+)$/,
  async function (this: KlikWorld, amount: string, zone: string) {
    const code = `C${randomUUID().replace(/-/g, "").slice(0, 9).toUpperCase()}`;
    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const response = await staff(this, "admin").post("/api/admin/promos", {
      code,
      type: "fixed_off",
      discountCentavos: Math.round(Number(amount.replace(/[₱,]/g, "")) * 100),
      minSubtotalCentavos: 20000,
      startsAt,
      endsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      perUserLimit: 1,
      zoneId: await zoneIdNamed(this, zone),
    });
    assert.equal(response.status, 201, response.bodyText);
    const { id } = (response.json as { data: { id: string } }).data;
    this.consoleCatalogPromo = { id, code, startsAt };
    this.consoleRecords.cleanups.push(async () => {
      await this.db.query("delete from public.promos where id = $1", [id]);
    });
  },
);

When(
  /^the admin (pauses|resumes) the promo code because "([^"]+)"$/,
  async function (this: KlikWorld, verb: string, reason: string) {
    this.lastResponse = await staff(this, "admin").post(
      `/api/admin/console/promos/${promo(this).id}/${verb === "pauses" ? "pause" : "resume"}`,
      { reason },
    );
    assert.equal(this.lastResponse.status, 200, this.lastResponse.bodyText);
  },
);

Then(
  "the Promo codes list shows the code as {string}",
  async function (this: KlikWorld, status: string) {
    const { code } = promo(this);
    this.lastResponse = await staff(this, "admin").request(
      "GET",
      `/api/admin/console/promos?q=${encodeURIComponent(code)}`,
    );
    const row = rows<PromoRowWire>(this).find((candidate) => candidate.code === code);
    assert.ok(row, `${code} is not listed`);
    assert.equal(row.status, status);
  },
);

Then(
  "the promo code's recent activity reads {string}, then {string}",
  async function (this: KlikWorld, latest: string, earlier: string) {
    this.lastResponse = await staff(this, "admin").request(
      "GET",
      `/api/admin/console/promos/${promo(this).id}/activity`,
    );
    const reasons = data<ActivityWire[]>(this)
      .map((entry) => entry.reason)
      .filter((reason): reason is string => reason !== null);
    assert.deepEqual(reasons.slice(0, 2), [latest, earlier]);
  },
);

When(
  "the admin moves the promo code's end to the day before it starts because {string}",
  async function (this: KlikWorld, reason: string) {
    const { id, startsAt } = promo(this);
    this.lastResponse = await staff(this, "admin").request(
      "PATCH",
      `/api/admin/console/promos/${id}`,
      {
        json: {
          endsAt: new Date(new Date(startsAt).getTime() - 86_400_000).toISOString(),
          reason,
        },
      },
    );
  },
);

// ---------------------------------------------------------------------------
// Allowed areas
// ---------------------------------------------------------------------------

async function removeArea(world: KlikWorld, name: string): Promise<void> {
  await world.db.query("delete from public.zones where name = $1", [name]);
}

/** A small square around Poblacion, Makati ([lng, lat] corners). */
const POBLACION: [number, number][] = [
  [121.03, 14.563],
  [121.038, 14.563],
  [121.038, 14.57],
  [121.03, 14.57],
];

When(
  /^the (admin|coordinator) adds the (barangay|city|provincial) area "([^"]+)" in "([^"]+)", "([^"]+)" launching in (\d+) days$/,
  async function (
    this: KlikWorld,
    who: string,
    zoneType: string,
    name: string,
    city: string,
    region: string,
    days: string,
  ) {
    if (who === "admin") {
      await removeArea(this, name);
      this.consoleRecords.cleanups.push(() => removeArea(this, name));
    }
    const launchesOn = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(
      new Date(Date.now() + Number(days) * 86_400_000),
    );
    this.lastResponse = await staff(this, who).post("/api/admin/console/areas", {
      name,
      city,
      region,
      zoneType,
      baseFeeCentavos: 3900,
      perKmCentavos: 1000,
      maxRadiusKm: 4,
      status: "coming_soon",
      launchesOn,
      ring: POBLACION,
    });
    if (who === "admin") assert.equal(this.lastResponse.status, 201, this.lastResponse.bodyText);
  },
);

async function areaNamed(world: KlikWorld, name: string): Promise<AreaRowWire> {
  world.lastResponse = await staff(world, "admin").request(
    "GET",
    `/api/admin/console/areas?q=${encodeURIComponent(name)}`,
  );
  const row = rows<AreaRowWire>(world).find((area) => area.name === name);
  assert.ok(row, `${name} is not listed`);
  return row;
}

Then(
  "the Allowed areas list shows {string} as {string}",
  async function (this: KlikWorld, name: string, status: string) {
    assert.equal((await areaNamed(this, name)).status, status);
  },
);

When(
  /^the admin (opens|pauses) the area "([^"]+)" because "([^"]+)"$/,
  async function (this: KlikWorld, verb: string, name: string, reason: string) {
    const area = await areaNamed(this, name);
    this.lastResponse = await staff(this, "admin").post(
      `/api/admin/console/areas/${area.id}/${verb === "opens" ? "resume" : "pause"}`,
      { reason },
    );
    assert.equal(this.lastResponse.status, 200, this.lastResponse.bodyText);
  },
);

Then("the Allowed areas list holds only {string}", function (this: KlikWorld, name: string) {
  assert.deepEqual(
    rows<AreaRowWire>(this).map((area) => area.name),
    [name],
  );
});
