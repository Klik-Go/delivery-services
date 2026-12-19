import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { FakeBetaListSwitch, InMemoryBetaTesters } from "../testing/beta-fakes";
import { FakeClock } from "../testing/fake-clock";
import { FakeSettings, MemoryAuditLog, OpsState } from "../testing/ops-fakes";
import { sessionUser } from "../testing/session-users";
import { BETA_LIST_FLAG, BetaListGate, BetaTesterService } from "./beta-tester-service";

const NOW = new Date("2026-12-19T01:30:00Z");

function setup(options: { readonly withFlag?: boolean } = {}) {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  if (options.withFlag ?? true) {
    state.flagsList.push({
      key: BETA_LIST_FLAG,
      description: null,
      enabled: false,
      rollout: {},
      updatedAt: NOW,
    });
  }
  const testers = new InMemoryBetaTesters(() => clock.now());
  testers.names.set("admin-1", "Jha Reyes");
  testers.customers.push(
    {
      userId: "carmen",
      phone: "+639171234567",
      name: "Carmen Dela Cruz",
      joinedAt: new Date("2026-12-10T00:00:00Z"),
    },
    {
      userId: "ben",
      phone: "+639181234567",
      name: null,
      joinedAt: new Date("2026-12-12T00:00:00Z"),
    },
  );
  let switchChanges = 0;
  const service = new BetaTesterService({
    access: new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state)),
    testers,
    settings: new FakeSettings(state),
    clock,
    onSwitchChanged: () => {
      switchChanges += 1;
    },
  });
  return {
    state,
    testers,
    service,
    switchChanges: () => switchChanges,
    admin: sessionUser("admin-1", [{ role: "admin" }]),
    adminWithoutSecondStep: sessionUser("admin-1", [{ role: "admin" }], "aal1"),
    coordinator: sessionUser("coord", [{ role: "coordinator", zoneId: "makati" }]),
    customer: sessionUser("carmen", [{ role: "customer" }], "aal1"),
  };
}

describe("BetaTesterService: the beta list", () => {
  it("adds a number typed any common way, with its label, and audits only its last digits", async () => {
    const { service, admin, state } = setup();
    const added = await service.add(admin, { phone: "0917 123 4567", note: " Carmen " });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.value).toMatchObject({
      phone: "+639171234567",
      note: "Carmen",
      addedByName: "Jha Reyes",
      hasAccount: true,
      customerName: "Carmen Dela Cruz",
    });
    expect(state.audit).toEqual([
      expect.objectContaining({
        action: "beta_tester.add",
        entityType: "beta_testers",
        entityId: added.value.id,
        meta: { phoneTail: "4567" },
      }),
    ]);
  });

  it("marks a number with no account yet, and keeps an empty label as none", async () => {
    const { service, admin } = setup();
    const added = await service.add(admin, { phone: "+63 995 000 1111", note: "   " });
    expect(added.ok && added.value).toMatchObject({
      phone: "+639950001111",
      note: null,
      hasAccount: false,
      customerName: null,
    });
  });

  it("refuses a number that is not a Philippine mobile", async () => {
    const { service, admin, testers } = setup();
    const result = await service.add(admin, { phone: "02 8123 4567" });
    expect(!result.ok && result.error.code).toBe("VALIDATION_FAILED");
    expect(testers.rows).toHaveLength(0);
  });

  it("refuses a number that is already on the list", async () => {
    const { service, admin } = setup();
    await service.add(admin, { phone: "09171234567" });
    const again = await service.add(admin, { phone: "+639171234567" });
    expect(!again.ok && again.error.code).toBe("CONFLICT");
  });

  it("removes a number from the list only, and lets it be added again later", async () => {
    const { service, admin, testers, state } = setup();
    const added = await service.add(admin, { phone: "09171234567" });
    if (!added.ok) throw new Error("add");
    const removed = await service.remove(admin, added.value.id);
    expect(removed).toEqual({ ok: true, value: { id: added.value.id } });
    expect(await testers.listed()).toEqual([]);
    // The row stays as history; the customer account is not touched.
    expect(testers.rows[0]?.removedAt).toEqual(NOW);
    expect(testers.customers.map((c) => c.userId)).toContain("carmen");
    expect(state.audit.at(-1)).toMatchObject({
      action: "beta_tester.remove",
      meta: { phoneTail: "4567" },
    });
    expect((await service.add(admin, { phone: "09171234567" })).ok).toBe(true);
  });

  it("says a number is missing when it was never listed or was already removed", async () => {
    const { service, admin } = setup();
    const added = await service.add(admin, { phone: "09171234567" });
    if (!added.ok) throw new Error("add");
    await service.remove(admin, added.value.id);
    const twice = await service.remove(admin, added.value.id);
    expect(!twice.ok && twice.error.code).toBe("NOT_FOUND");
  });

  it("shows the switch, the list and customers who are not on it yet", async () => {
    const { service, admin } = setup();
    await service.add(admin, { phone: "09171234567" });
    const overview = await service.overview(admin);
    expect(overview.ok).toBe(true);
    if (!overview.ok) return;
    expect(overview.value.listOnly).toBe(false);
    expect(overview.value.testers.map((t) => t.phone)).toEqual(["+639171234567"]);
    expect(overview.value.unlisted.map((c) => c.userId)).toEqual(["ben"]);
  });

  it("is for admins with a second step only", async () => {
    const { service, coordinator, customer, adminWithoutSecondStep } = setup();
    for (const user of [coordinator, customer, adminWithoutSecondStep, null]) {
      const results = [
        await service.overview(user),
        await service.add(user, { phone: "09171234567" }),
        await service.remove(user, "00000000-0000-4000-9000-000000000001"),
        await service.setListOnly(user, true),
      ];
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(["FORBIDDEN", "UNAUTHORIZED"]).toContain(result.error.code);
      }
    }
  });
});

describe("BetaTesterService: the beta-list-only switch", () => {
  it("cannot be switched on while the list is empty", async () => {
    const { service, admin, state } = setup();
    const result = await service.setListOnly(admin, true);
    expect(!result.ok && result.error.code).toBe("VALIDATION_FAILED");
    expect(state.flagsList[0]?.enabled).toBe(false);
  });

  it("switches on and off, tells the cache and audits each change", async () => {
    const { service, admin, state, switchChanges } = setup();
    await service.add(admin, { phone: "09171234567" });
    expect(await service.setListOnly(admin, true)).toEqual({ ok: true, value: { listOnly: true } });
    expect(state.flagsList[0]?.enabled).toBe(true);
    expect(switchChanges()).toBe(1);
    expect(state.audit.at(-1)).toMatchObject({
      action: "feature_flag.update",
      meta: { key: BETA_LIST_FLAG, enabled: true },
    });
    // Asking for the state it is already in changes and records nothing.
    const audits = state.audit.length;
    await service.setListOnly(admin, true);
    expect(state.audit).toHaveLength(audits);
    await service.setListOnly(admin, false);
    expect(state.flagsList[0]?.enabled).toBe(false);
    expect(switchChanges()).toBe(2);
  });

  it("reports a missing switch row as not found", async () => {
    const { service, admin } = setup({ withFlag: false });
    const result = await service.setListOnly(admin, false);
    expect(!result.ok && result.error.code).toBe("NOT_FOUND");
  });
});

describe("BetaListGate", () => {
  it("lets every number through while the switch is off", async () => {
    const listSwitch = new FakeBetaListSwitch();
    const gate = new BetaListGate({ listSwitch, testers: new InMemoryBetaTesters() });
    expect(await gate.allows("+639171234567")).toBe(true);
  });

  it("lets only listed numbers through while the switch is on", async () => {
    const listSwitch = new FakeBetaListSwitch();
    listSwitch.on = true;
    const testers = new InMemoryBetaTesters();
    await testers.add({ phone: "+639171234567", note: null, addedBy: "admin-1" });
    const gate = new BetaListGate({ listSwitch, testers });
    expect(await gate.allows("+639171234567")).toBe(true);
    expect(await gate.allows("+639181234567")).toBe(false);
  });
});
