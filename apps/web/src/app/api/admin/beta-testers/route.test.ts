import {
  AuthorizationService,
  BETA_LIST_FLAG,
  BetaTesterService,
  ConsoleAccess,
  type SessionUser,
} from "@klikgo/core";
import {
  FakeClock,
  FakeSettings,
  InMemoryBetaTesters,
  MemoryAuditLog,
  MemoryLogger,
  OpsState,
  sessionUser,
} from "@klikgo/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "zone-1" }]);

const state: { user: SessionUser | null; container: unknown } = { user: null, container: null };

vi.mock("@/server/auth/session", () => ({ getSessionUser: () => Promise.resolve(state.user) }));
vi.mock("@/server/container", () => ({ getContainer: () => state.container }));

const { GET, POST } = await import("./route");
const { DELETE } = await import("./[testerId]/route");
const { PUT } = await import("./switch/route");

function world(): void {
  const clock = new FakeClock(new Date("2026-12-19T01:30:00Z"));
  const ops = new OpsState(() => clock.now());
  ops.flagsList.push({
    key: BETA_LIST_FLAG,
    description: null,
    enabled: false,
    rollout: {},
    updatedAt: clock.now(),
  });
  const testers = new InMemoryBetaTesters(() => clock.now());
  testers.customers.push({
    userId: "carmen",
    phone: "+639171234567",
    name: "Carmen Dela Cruz",
    joinedAt: new Date("2026-12-10T00:00:00Z"),
  });
  const authz = new AuthorizationService();
  state.container = {
    logger: new MemoryLogger(),
    authz,
    betaTesters: new BetaTesterService({
      access: new ConsoleAccess(authz, new MemoryAuditLog(ops)),
      testers,
      settings: new FakeSettings(ops),
      clock,
    }),
  };
}

const send = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(body),
  headers: { "content-type": "application/json" },
});

interface Envelope {
  data: unknown;
  error: { code: string; message: string } | null;
}

async function read(response: Response): Promise<Envelope> {
  return (await response.json()) as Envelope;
}

const URL_BASE = "http://localhost/api/admin/beta-testers";

describe("beta tester routes", () => {
  beforeEach(() => {
    world();
    state.user = admin;
  });

  it("lists, adds, switches on, and removes a number", async () => {
    const before = await read(await GET(new Request(URL_BASE)));
    expect(before.data).toMatchObject({
      listOnly: false,
      testers: [],
      unlisted: [{ phone: "+639171234567" }],
    });

    const added = await POST(
      new Request(URL_BASE, send("POST", { phone: "0917 123 4567", note: "Carmen" })),
    );
    expect(added.status).toBe(201);
    const tester = (await read(added)).data as { id: string; phone: string; hasAccount: boolean };
    expect(tester).toMatchObject({ phone: "+639171234567", hasAccount: true });

    const on = await PUT(new Request(`${URL_BASE}/switch`, send("PUT", { enabled: true })));
    expect((await read(on)).data).toEqual({ listOnly: true });

    const removed = await DELETE(new Request(`${URL_BASE}/${tester.id}`, { method: "DELETE" }), {
      params: Promise.resolve({ testerId: tester.id }),
    });
    expect(removed.status).toBe(200);
    const after = await read(await GET(new Request(URL_BASE)));
    expect(after.data).toMatchObject({ listOnly: true, testers: [] });
  });

  it("rejects a bad number, a duplicate, a bad id and a bad switch value", async () => {
    const landline = await POST(new Request(URL_BASE, send("POST", { phone: "02 8123 4567" })));
    expect(landline.status).toBe(400);
    const empty = await POST(new Request(URL_BASE, send("POST", { phone: "" })));
    expect(empty.status).toBe(400);

    await POST(new Request(URL_BASE, send("POST", { phone: "09171234567" })));
    const again = await POST(new Request(URL_BASE, send("POST", { phone: "+639171234567" })));
    expect(again.status).toBe(409);

    const badId = await DELETE(new Request(`${URL_BASE}/nope`, { method: "DELETE" }), {
      params: Promise.resolve({ testerId: "nope" }),
    });
    expect(badId.status).toBe(400);
    const missing = "00000000-0000-4000-9000-000000000999";
    const gone = await DELETE(new Request(`${URL_BASE}/${missing}`, { method: "DELETE" }), {
      params: Promise.resolve({ testerId: missing }),
    });
    expect(gone.status).toBe(404);

    const badSwitch = await PUT(new Request(`${URL_BASE}/switch`, send("PUT", { enabled: "on" })));
    expect(badSwitch.status).toBe(400);
  });

  it("will not switch on while the list is empty", async () => {
    const on = await PUT(new Request(`${URL_BASE}/switch`, send("PUT", { enabled: true })));
    expect(on.status).toBe(400);
  });

  it("asks a signed-out visitor to sign in and keeps coordinators out", async () => {
    state.user = null;
    expect((await GET(new Request(URL_BASE))).status).toBe(401);
    state.user = coordinator;
    expect((await GET(new Request(URL_BASE))).status).toBe(403);
    const add = await POST(new Request(URL_BASE, send("POST", { phone: "09171234567" })));
    expect(add.status).toBe(403);
  });
});
