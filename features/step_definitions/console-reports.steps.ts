import assert from "node:assert/strict";
import { Before, Then, When } from "@cucumber/cucumber";
import { ApiClient, type ApiResponse } from "../support/api-client";
import { BASE_URL, type KlikWorld } from "../support/world";

/*
 * Phase 14.2e: Reports and scheduled reports through the console's BFF routes. Schedules a
 * scenario adds are deleted afterwards with their runs (the console-records After hook runs the
 * cleanups). The scheduled scenario runs the background jobs, so it needs CRON_SECRET.
 */

const CRON_SECRET = process.env.CRON_SECRET;

Before({ tags: "@jobs" }, function () {
  return CRON_SECRET ? undefined : "skipped";
});

interface ScheduleRowWire {
  id: string;
  name: string;
  status: string;
  stoppedAt: string | null;
}

interface RunWire {
  id: string;
  status: string;
  period: { from: string; to: string };
  recipientCount: number;
}

const lastRun = new WeakMap<KlikWorld, string>();

function admin(world: KlikWorld): ApiClient {
  assert.ok(world.ops.admin, "No admin is signed in");
  return world.ops.admin.client;
}

function data<T>(response: ApiResponse): T {
  const json = response.json as { data?: T } | undefined;
  assert.ok(json?.data !== undefined, `No data (${String(response.status)}): ${response.bodyText}`);
  return json.data;
}

/** A Manila calendar day, `days` before today. */
function manilaDay(days = 0): string {
  return new Date(Date.now() + 8 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 10);
}

function forget(world: KlikWorld, name: string): void {
  world.consoleRecords.cleanups.push(async () => {
    await world.db.query(
      `delete from public.report_runs where schedule_id in
         (select id from public.report_schedules where name = $1)`,
      [name],
    );
    await world.db.query("delete from public.report_schedules where name = $1", [name]);
  });
}

async function schedule(
  world: KlikWorld,
  body: Record<string, unknown> & { name: string },
): Promise<void> {
  forget(world, body.name);
  world.lastResponse = await admin(world).post("/api/admin/console/reports", {
    zoneId: null,
    weekday: null,
    monthDay: null,
    paused: false,
    ...body,
  });
}

async function scheduleByName(
  world: KlikWorld,
  name: string,
  tab = "all",
): Promise<ScheduleRowWire> {
  world.lastResponse = await admin(world).request(
    "GET",
    `/api/admin/console/reports?tab=${tab}&q=${encodeURIComponent(name)}`,
  );
  const page = data<{ rows: ScheduleRowWire[] }>(world.response());
  const row = page.rows.find((r) => r.name === name);
  assert.ok(row, `${name} is not listed under ${tab}`);
  return row;
}

async function runsOf(world: KlikWorld, name: string): Promise<RunWire[]> {
  const row = await scheduleByName(world, name);
  const response = await admin(world).request("GET", `/api/admin/console/reports/${row.id}/runs`);
  return data<RunWire[]>(response);
}

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

When(
  "the admin schedules {string} as a weekly rider performance report on Friday at 6 AM in Excel for themselves",
  async function (this: KlikWorld, name: string) {
    await schedule(this, {
      name,
      kind: "rider_performance",
      format: "xlsx",
      frequency: "weekly",
      weekday: 5,
      hour: 6,
      recipients: [this.ops.admin?.userId],
    });
    assert.equal(this.response().status, 201, this.response().bodyText);
  },
);

When(
  /^the admin scheduled "([^"]+)" as a monthly sales summary on the 1st at 9 AM in PDF for themselves$/,
  async function (this: KlikWorld, name: string) {
    await schedule(this, {
      name,
      kind: "sales_summary",
      format: "pdf",
      frequency: "monthly",
      monthDay: 1,
      hour: 9,
      recipients: [this.ops.admin?.userId],
    });
    assert.equal(this.response().status, 201, this.response().bodyText);
  },
);

When(
  "the admin schedules a weekly report without a day of the week",
  async function (this: KlikWorld) {
    await schedule(this, {
      name: "No day weekly",
      kind: "area_demand",
      format: "csv",
      frequency: "weekly",
      hour: 6,
      recipients: [this.ops.admin?.userId],
    });
  },
);

When(
  "the admin schedules {string} for the coordinator",
  async function (this: KlikWorld, name: string) {
    await schedule(this, {
      name,
      kind: "area_demand",
      format: "csv",
      frequency: "daily",
      hour: 7,
      recipients: [this.ops.coordinator?.userId],
    });
  },
);

When("the coordinator opens the Reports list", async function (this: KlikWorld) {
  assert.ok(this.ops.coordinator, "No coordinator is signed in");
  this.lastResponse = await this.ops.coordinator.client.request(
    "GET",
    "/api/admin/console/reports",
  );
});

Then(
  "the Reports list shows {string} as {string}",
  async function (this: KlikWorld, name: string, status: string) {
    const row = await scheduleByName(this, name);
    assert.equal(row.status, status);
  },
);

Then("the stopped Reports list shows {string}", async function (this: KlikWorld, name: string) {
  const row = await scheduleByName(this, name, "stopped");
  assert.equal(row.status, "stopped");
  assert.ok(row.stoppedAt);
});

When(
  /^the admin (stops|restores) "([^"]+)" because "([^"]+)"$/,
  async function (this: KlikWorld, verb: string, name: string, reason: string) {
    const row = await scheduleByName(this, name, verb === "stops" ? "all" : "stopped");
    this.lastResponse = await admin(this).post(
      `/api/admin/console/reports/${row.id}/${verb === "stops" ? "stop" : "restore"}`,
      { reason },
    );
    assert.equal(this.response().status, 200, this.response().bodyText);
  },
);

When(
  "the admin pauses {string} because {string}",
  async function (this: KlikWorld, name: string, reason: string) {
    const row = await scheduleByName(this, name);
    this.lastResponse = await admin(this).request("PATCH", `/api/admin/console/reports/${row.id}`, {
      json: {
        name,
        kind: "sales_summary",
        format: "pdf",
        frequency: "monthly",
        weekday: null,
        monthDay: 1,
        hour: 9,
        zoneId: null,
        recipients: [this.ops.admin?.userId],
        paused: true,
        reason,
      },
    });
    assert.equal(this.response().status, 200, this.response().bodyText);
  },
);

// ---------------------------------------------------------------------------
// The background job
// ---------------------------------------------------------------------------

When(
  "{string} falls due and the platform runs its background jobs",
  async function (this: KlikWorld, name: string) {
    await this.db.query(
      "update public.report_schedules set next_run_at = now() - interval '1 minute' where name = $1",
      [name],
    );
    this.lastResponse = await new ApiClient(BASE_URL).request("POST", "/api/internal/jobs", {
      headers: { authorization: `Bearer ${CRON_SECRET ?? ""}` },
    });
    assert.equal(this.lastResponse.status, 200, this.lastResponse.bodyText);
  },
);

Then(
  "{string} was made for the 7 days before and sent to {int} person",
  async function (this: KlikWorld, name: string, people: number) {
    const [run] = await runsOf(this, name);
    assert.ok(run, `${name} has no runs`);
    assert.equal(run.status, "delivered");
    assert.equal(run.recipientCount, people);
    assert.equal(run.period.to, manilaDay(1));
    assert.equal(run.period.from, manilaDay(7));
    lastRun.set(this, run.id);
  },
);

Then(
  "the admin is told in KlikGo that {string} is ready",
  async function (this: KlikWorld, name: string) {
    const told = await this.db.query<{ channel: string }>(
      `select channel::text from public.notifications
        where user_id = $1 and template = 'report_ready' and payload->>'name' = $2`,
      [this.ops.admin?.userId, name],
    );
    assert.ok(
      told.some((n) => n.channel === "in_app"),
      `No in-app notice for ${name}: ${JSON.stringify(told)}`,
    );
  },
);

When(
  "the admin downloads the latest {string} file",
  async function (this: KlikWorld, name: string) {
    const [run] = await runsOf(this, name);
    assert.ok(run, `${name} has no runs`);
    this.lastResponse = await admin(this).request(
      "GET",
      `/api/admin/console/reports/runs/${run.id}/download`,
    );
  },
);

Then(
  "the file is an Excel workbook named like {string}",
  function (this: KlikWorld, prefix: string) {
    const response = this.response();
    assert.equal(response.status, 200, response.bodyText.slice(0, 200));
    assert.equal(
      response.headers.get("content-type"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    assert.match(
      response.headers.get("content-disposition") ?? "",
      new RegExp(`attachment; filename="${prefix}.*\\.xlsx"`),
    );
    assert.equal(response.bodyText.slice(0, 2), "PK");
  },
);

// ---------------------------------------------------------------------------
// Run now
// ---------------------------------------------------------------------------

When(
  "the admin runs the sales summary for the last 7 days as CSV",
  async function (this: KlikWorld) {
    this.lastResponse = await admin(this).post("/api/admin/console/reports/run", {
      kind: "sales_summary",
      format: "csv",
      zoneId: null,
      from: manilaDay(7),
      to: manilaDay(1),
    });
  },
);

When("the admin runs the sales summary for days next year", async function (this: KlikWorld) {
  const year = Number(manilaDay().slice(0, 4)) + 1;
  this.lastResponse = await admin(this).post("/api/admin/console/reports/run", {
    kind: "sales_summary",
    format: "csv",
    zoneId: null,
    from: `${String(year)}-01-01`,
    to: `${String(year)}-01-07`,
  });
});

Then("the report is made with {int} rows", function (this: KlikWorld, rows: number) {
  assert.equal(this.response().status, 201, this.response().bodyText);
  const made = data<{ runId: string; rowCount: number }>(this.response());
  assert.equal(made.rowCount, rows);
  lastRun.set(this, made.runId);
  this.consoleRecords.cleanups.push(async () => {
    await this.db.query("delete from public.report_runs where id = $1", [made.runId]);
  });
});

When("the admin downloads that report", async function (this: KlikWorld) {
  const runId = lastRun.get(this);
  assert.ok(runId, "No report was made in this scenario");
  this.lastResponse = await admin(this).request(
    "GET",
    `/api/admin/console/reports/runs/${runId}/download`,
  );
});

Then("the file is a CSV that starts with {string}", function (this: KlikWorld, start: string) {
  const response = this.response();
  assert.equal(response.status, 200, response.bodyText.slice(0, 200));
  assert.equal(response.headers.get("content-type"), "text/csv");
  assert.ok(
    // toCsv quotes every cell; compare the values.
    response.bodyText
      .replace(/^\uFEFF/, "")
      .replace(/"/g, "")
      .startsWith(start),
    response.bodyText.slice(0, 80),
  );
});
