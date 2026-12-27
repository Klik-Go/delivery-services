import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import {
  inviteState,
  matchesQuery,
  pageOf,
  type InviteLike,
  type InviteState,
} from "../../apps/web/src/components/console/tool-lists";

/*
 * Phase 14.2f: the rules the console's tool pages apply in the browser (invite status, search,
 * paging). The pages themselves are covered by e2e/console-tools.spec.ts.
 */

const NOW = new Date("2026-12-27T05:00:00Z");
const PAST = "2026-12-20T00:00:00Z";
const FUTURE = "2027-01-20T00:00:00Z";

const HISTORIES: Record<string, InviteLike> = {
  "made and never sent": { expiresAt: FUTURE, sentAt: null, redeemedAt: null },
  "texted to the waitlist": { expiresAt: FUTURE, sentAt: PAST, redeemedAt: null },
  "used after it was texted": { expiresAt: FUTURE, sentAt: PAST, redeemedAt: PAST },
  "never used and past its expiry date": { expiresAt: PAST, sentAt: null, redeemedAt: null },
  "used, and its expiry date has passed since": {
    expiresAt: PAST,
    sentAt: null,
    redeemedAt: "2026-12-19T00:00:00Z",
  },
};

const LABELS: Record<InviteState, string> = {
  open: "Not used",
  sent: "Texted",
  used: "Used",
  expired: "Expired",
};

interface ToolsState {
  invite?: InviteLike;
  status?: string;
  places?: string[];
  found?: string[];
  ratings?: number[];
  page?: number;
  shown?: { page: number; rows: number };
}

const state = new WeakMap<object, ToolsState>();
const of = (world: object): ToolsState => {
  const current = state.get(world) ?? {};
  state.set(world, current);
  return current;
};

Given("an invite code that was {}", function (this: object, history: string) {
  const invite = HISTORIES[history];
  assert.ok(invite, `Unknown history: ${history}`);
  of(this).invite = invite;
});

When("the admin looks at the invite list", function (this: object) {
  const { invite } = of(this);
  assert.ok(invite);
  of(this).status = LABELS[inviteState(invite, NOW)];
});

Then("the code reads {string}", function (this: object, expected: string) {
  assert.equal(of(this).status, expected);
});

Given(
  "support messages from {string} and {string}",
  function (this: object, first: string, second: string) {
    of(this).places = [first, second];
  },
);

When("the coordinator searches for {string}", function (this: object, query: string) {
  of(this).found = (of(this).places ?? []).filter((place) => matchesQuery(query, [place]));
});

Then("only the message from {string} is listed", function (this: object, place: string) {
  assert.deepEqual(of(this).found, [place]);
});

Given(
  "{int} low ratings to follow up, {int} to a page",
  function (this: object, total: number, size: number) {
    assert.equal(size, 20);
    of(this).ratings = Array.from({ length: total }, (_, index) => index);
  },
);

Given("the coordinator is on page {int}", function (this: object, page: number) {
  of(this).page = page;
});

When("{int} of them are marked as done", function (this: object, done: number) {
  const left = (of(this).ratings ?? []).slice(done);
  const slice = pageOf(left, of(this).page ?? 1, 20);
  of(this).shown = { page: slice.page, rows: slice.rows.length };
});

Then(
  "the list shows page {int} with {int} ratings",
  function (this: object, page: number, rows: number) {
    assert.deepEqual(of(this).shown, { page, rows });
  },
);
