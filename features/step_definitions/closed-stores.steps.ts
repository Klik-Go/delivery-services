import assert from "node:assert/strict";
import { Then, When } from "@cucumber/cucumber";
import type { KlikWorld } from "../support/world";

/** What the store page and the cart quote say about taking orders now. */
interface OrderWindowView {
  readonly opening: {
    readonly open: boolean;
    readonly opensAt: { readonly day: string; readonly time: string } | null;
  };
  readonly firstSlot: string | null;
}

const storePages = new WeakMap<KlikWorld, OrderWindowView>();

function orderWindow(value: unknown, what: string): OrderWindowView {
  const view = value as Partial<OrderWindowView> | undefined;
  assert.ok(view?.opening, `${what} has no open state`);
  assert.ok(view.firstSlot !== undefined, `${what} has no first slot`);
  // Only these two fields: the store page also carries the store and its menu.
  return { opening: view.opening, firstSlot: view.firstSlot };
}

When("they open the store page of {string}", async function (this: KlikWorld, name: string) {
  const [store] = await this.db.query<{ slug: string }>(
    `select slug from public.merchants where name = $1`,
    [name],
  );
  assert.ok(store, `No store ${name}`);
  this.lastResponse = await this.api.request("GET", `/api/stores/${store.slug}`);
  assert.equal(this.lastResponse.status, 200, this.lastResponse.bodyText);
  const json = this.lastResponse.json as { data?: unknown } | undefined;
  storePages.set(this, orderWindow(json?.data, "The store page"));
});

function storePage(world: KlikWorld): OrderWindowView {
  const page = storePages.get(world);
  assert.ok(page, "No store page opened yet");
  return page;
}

Then("the store page says the store is open", function (this: KlikWorld) {
  assert.deepEqual(storePage(this).opening, { open: true, opensAt: null });
});

Then(
  "the store page says the store is closed with nothing to schedule today",
  function (this: KlikWorld) {
    // The owner's toggle: closed until they open it again, so no opening time either.
    assert.deepEqual(storePage(this), { opening: { open: false, opensAt: null }, firstSlot: null });
  },
);

Then("the cart says the store is open", function (this: KlikWorld) {
  assert.deepEqual(orderWindow(this.discovery.quote, "The cart quote").opening, {
    open: true,
    opensAt: null,
  });
});

Then(
  "the cart says the store is closed with nothing to schedule today",
  function (this: KlikWorld) {
    const quote = orderWindow(this.discovery.quote, "The cart quote");
    assert.deepEqual(
      { opening: quote.opening, firstSlot: quote.firstSlot },
      { opening: { open: false, opensAt: null }, firstSlot: null },
    );
  },
);
