import assert from "node:assert/strict";
import { Then, When } from "@cucumber/cucumber";
import { THEME_COOKIE_NAME } from "@klikgo/types";
import type { KlikWorld } from "../support/world";

/** The class list the server put on <html>, so the first paint already has the right theme. */
function htmlClasses(world: KlikWorld): string[] {
  const match = /<html[^>]*\bclass="([^"]*)"/.exec(world.response().bodyText);
  assert.ok(match?.[1] !== undefined, "the page has no <html class>");
  return match[1].split(/\s+/);
}

When("I open {string} with no saved appearance", async function (this: KlikWorld, path: string) {
  this.api.cookies.delete(THEME_COOKIE_NAME);
  this.lastResponse = await this.api.request("GET", path);
  assert.equal(this.lastResponse.status, 200);
});

When(
  "I open {string} having chosen {string} on this device",
  async function (this: KlikWorld, path: string, theme: string) {
    this.api.cookies.set(THEME_COOKIE_NAME, theme);
    this.lastResponse = await this.api.request("GET", path);
    assert.equal(this.lastResponse.status, 200);
  },
);

Then("the page is drawn in light mode", function (this: KlikWorld) {
  assert.ok(!htmlClasses(this).includes("dark"), "expected no dark class on <html>");
});

Then("the page is drawn in dark mode", function (this: KlikWorld) {
  assert.ok(htmlClasses(this).includes("dark"), "expected the dark class on <html>");
});
