import { randomUUID } from "node:crypto";
import { LOG_ACTION_SETS } from "@klikgo/core";
import { getPrismaClient } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runWithRequestContext } from "../logging/request-context";
import { PrismaConsoleLogs } from "./prisma-console-logs";
import { PrismaConsoleRoles } from "./prisma-console-roles";
import { PrismaConsoleUsers } from "./prisma-console-users";
import { PrismaSignInAudit } from "./prisma-sign-in-audit";
import { PrismaAuditLog } from "./prisma-ops-repositories";
import { PrismaUserRoleRepository } from "./prisma-user-role-repository";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

const ADMIN = "5eed0000-0000-4000-8000-0000000000a1";
const NENA_STORE = "5eed0000-0000-4000-8000-000000000101";
const FIRST_PAGE = { offset: 0, limit: 50 };
const ALL = { q: undefined, role: undefined, twoStep: undefined } as const;

/**
 * Users, roles and activity-log read models against the seeded database. People this file adds
 * carry a random suffix and are deleted afterwards (audit rows stay: the log is append-only).
 */
describeDb("console access (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const roles = new PrismaConsoleRoles(prisma);
  const users = new PrismaConsoleUsers(prisma);
  const logs = new PrismaConsoleLogs(prisma);
  const signIns = new PrismaSignInAudit(prisma);
  const audit = new PrismaAuditLog(prisma);
  const rolesFor = new PrismaUserRoleRepository(prisma);
  const suffix = randomUUID().slice(0, 6);
  const people = { lead: randomUUID(), invitee: randomUUID(), helper: randomUUID() };
  const email = (who: string): string => `${who}-${suffix}@access.klikgo.test`;
  const createdRoles: string[] = [];
  const since = new Date(Date.now() - 60_000);

  async function addPerson(id: string, who: string, fullName: string): Promise<void> {
    await prisma.$executeRaw`
      insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data,
                              raw_user_meta_data, confirmation_token, recovery_token,
                              email_change_token_new, email_change, created_at, updated_at)
      values (${id}::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated',
              'authenticated', ${email(who)}, '{"provider":"email"}',
              jsonb_build_object('full_name', ${fullName}::text), '', '', '', '', now(), now())`;
  }

  beforeAll(async () => {
    await addPerson(people.lead, "lead", `Lead ${suffix}`);
    await addPerson(people.invitee, "invitee", `Invitee ${suffix}`);
    await addPerson(people.helper, "helper", `Helper ${suffix}`);
    const zone = await prisma.zones.findFirstOrThrow({ where: { slug: "makati" } });
    await prisma.user_roles.createMany({
      data: [
        { user_id: people.lead, role: "coordinator", zone_id: zone.id, granted_by: ADMIN },
        {
          user_id: people.invitee,
          role: "merchant_staff",
          merchant_id: NENA_STORE,
          granted_by: ADMIN,
        },
        { user_id: people.helper, role: "admin", granted_by: ADMIN },
      ],
    });
    // The invitee has an invite they never accepted; the lead accepted theirs.
    await prisma.invites.createMany({
      data: [
        {
          email: email("invitee"),
          role: "merchant_staff",
          merchant_id: NENA_STORE,
          invited_by: ADMIN,
          expires_at: new Date(Date.now() + 7 * 86_400_000),
        },
        {
          email: email("lead"),
          role: "coordinator",
          zone_id: zone.id,
          invited_by: ADMIN,
          expires_at: new Date(Date.now() + 7 * 86_400_000),
          accepted_at: new Date(),
          accepted_by: people.lead,
        },
      ],
    });
    await prisma.$executeRaw`
      insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
      values (gen_random_uuid(), ${people.lead}::uuid, ${`totp-${suffix}`}, 'totp', 'verified', now(), now(), 'x')`;
  });

  afterAll(async () => {
    const ids = Object.values(people);
    await prisma.invites.deleteMany({
      where: { email: { in: [email("lead"), email("invitee"), email("helper")] } },
    });
    await prisma.user_roles.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.console_roles.deleteMany({ where: { id: { in: createdRoles } } });
    await prisma.$executeRaw`delete from auth.users where id = any(${ids}::uuid[])`;
  });

  describe("custom roles", () => {
    it("creates a role, refuses a duplicate name ignoring case, and edits it", async () => {
      const id = await roles.create(
        {
          name: `Night ${suffix}`,
          description: null,
          baseRole: "coordinator",
          permissions: ["orders.view"],
        },
        ADMIN,
      );
      expect(id).not.toBeNull();
      if (!id) return;
      createdRoles.push(id);

      const again = await roles.create(
        {
          name: ` night ${suffix.toUpperCase()} `.trim(),
          description: null,
          baseRole: "admin",
          permissions: ["orders.view"],
        },
        ADMIN,
      );
      const other = await roles.create(
        {
          name: `Day ${suffix}`,
          description: "Days",
          baseRole: "admin",
          permissions: ["promos.view"],
        },
        ADMIN,
      );
      if (other) createdRoles.push(other);
      const clash = await roles.update(id, { name: `DAY ${suffix}` });
      const edited = await roles.update(id, {
        description: "Nights",
        permissions: ["orders.view", "riders.view"],
      });
      const missing = await roles.update(randomUUID(), { name: "Ghost" });

      expect(again).toBeNull();
      expect(clash).toBe("name_taken");
      expect(edited).toBe("ok");
      expect(missing).toBe("missing");
      expect(await roles.role(id)).toMatchObject({
        name: `Night ${suffix}`,
        description: "Nights",
        baseRole: "coordinator",
        permissions: ["orders.view", "riders.view"],
        users: 0,
        archivedAt: null,
      });
    });

    it("counts active holders, narrows the holder's rights and archives", async () => {
      const [id] = createdRoles;
      if (!id) throw new Error("role missing");
      const grant = await prisma.user_roles.findFirstOrThrow({
        where: { user_id: people.lead, role: "coordinator" },
      });
      await users.setConsoleRole(grant.id, id);

      expect((await roles.role(id))?.users).toBe(1);
      // The sign-up trigger's customer role comes first (oldest grant).
      expect(await rolesFor.rolesFor(people.lead)).toEqual([
        { role: "customer", merchantId: null, zoneId: null },
        {
          role: "coordinator",
          merchantId: null,
          zoneId: grant.zone_id,
          consoleRole: { id, name: `Night ${suffix}`, permissions: ["orders.view", "riders.view"] },
        },
      ]);

      const holders = await roles.builtInHolders();
      expect(holders.admin).toBeGreaterThanOrEqual(2);
      expect(await roles.consoleUsers()).toBeGreaterThanOrEqual(4);
      expect((await roles.customRoles()).map((r) => r.id)).toEqual(
        expect.arrayContaining(createdRoles),
      );

      expect(await roles.setArchived(id, true)).toBe(true);
      expect((await roles.role(id))?.archivedAt).toBeInstanceOf(Date);
      expect(await roles.setArchived(id, false)).toBe(true);
      expect(await roles.setArchived(randomUUID(), true)).toBe(false);
      await users.setConsoleRole(grant.id, null);
    });

    it("reports the latest role change from the activity log", async () => {
      const [id] = createdRoles;
      await audit.record({
        actorId: ADMIN,
        actorRole: "admin",
        action: "role.update",
        entityType: "console_roles",
        entityId: id ?? null,
        meta: { reason: "Test" },
      });
      expect(await roles.lastChange()).toMatchObject({ by: "Ada Admin" });
    });
  });

  describe("users", () => {
    it("lists staff and riders with their status, roles and two-step sign-in, never customers", async () => {
      const rows = await users.rows({ tab: "all", ...ALL, q: suffix }, FIRST_PAGE);
      const byId = new Map(rows.map((row) => [row.id, row]));

      expect(byId.get(people.lead)).toMatchObject({
        name: `Lead ${suffix}`,
        status: "active",
        twoStep: true,
        grants: [expect.objectContaining({ role: "coordinator", zoneName: "Makati City" })],
      });
      expect(byId.get(people.invitee)).toMatchObject({
        status: "invited",
        twoStep: false,
        grants: [
          expect.objectContaining({
            role: "merchant_staff",
            merchantName: "Aling Nena's Karinderya",
          }),
        ],
      });
      expect(byId.get(people.invitee)?.inviteExpiresAt).toBeInstanceOf(Date);

      const everyone = await users.rows({ tab: "all", ...ALL }, { offset: 0, limit: 500 });
      expect(everyone.some((row) => row.name === "Carmen Customer")).toBe(false);
      const rico = everyone.find((row) => row.name === "Rico Rider");
      expect(rico).toMatchObject({ twoStep: null, phoneLast4: "0021" });
    });

    it("filters by tab, role, two-step and search, and counts each tab", async () => {
      const ids = async (filter: Partial<Parameters<PrismaConsoleUsers["rows"]>[0]>) =>
        (await users.rows({ tab: "all", ...ALL, q: suffix, ...filter }, FIRST_PAGE)).map(
          (r) => r.id,
        );

      expect(await ids({ tab: "invited" })).toEqual([people.invitee]);
      expect(await ids({ tab: "admins" })).toEqual(
        expect.arrayContaining([people.lead, people.helper]),
      );
      expect(await ids({ role: "merchant_staff" })).toEqual([people.invitee]);
      expect(await ids({ twoStep: "on" })).toEqual([people.lead]);
      expect(await ids({ tab: "riders" })).toEqual([]);

      const counts = await users.counts({ ...ALL, q: suffix });
      expect(counts).toEqual({
        all: 3,
        admins: 2,
        merchant_staff: 1,
        riders: 0,
        invited: 1,
        disabled: 0,
      });
    });

    it("computes the headline figures", async () => {
      const stats = await users.stats(new Date(Date.now() - 7 * 86_400_000));
      expect(stats.admins).toBeGreaterThanOrEqual(4);
      expect(stats.fullAdmins).toBeGreaterThanOrEqual(2);
      expect(stats.stores).toBeGreaterThanOrEqual(5);
      expect(stats.invited).toBeGreaterThanOrEqual(1);
      expect(stats.invitedLast7Days).toBeGreaterThanOrEqual(1);
      expect(stats.staffWithTwoStep).toBeLessThanOrEqual(stats.staff);
    });

    it("renames, disables (dropping every role at once) and enables someone", async () => {
      await users.setName(people.helper, `Helper Two ${suffix}`);
      expect((await users.fullAdmins()).includes(people.helper)).toBe(true);

      await users.setStatus(people.helper, "suspended");
      expect(await users.user(people.helper)).toMatchObject({ status: "disabled" });
      expect(await rolesFor.rolesFor(people.helper)).toEqual([]);
      expect((await users.fullAdmins()).includes(people.helper)).toBe(false);
      const disabled = await users.rows({ tab: "disabled", ...ALL, q: suffix }, FIRST_PAGE);
      expect(disabled.map((r) => r.name)).toEqual([`Helper Two ${suffix}`]);

      await users.setStatus(people.helper, "active");
      expect((await rolesFor.rolesFor(people.helper)).map((g) => g.role).sort()).toEqual([
        "admin",
        "customer",
      ]);
    });

    it("finds who holds a grant and removes it", async () => {
      const record = await users.user(people.helper);
      const grant = record?.grants.find((g) => g.role === "admin");
      expect(grant).toBeDefined();
      if (!grant) return;

      expect(await users.ownerOfGrant(grant.id)).toBe(people.helper);
      expect(await users.removeGrant(grant.id)).toBe(true);
      expect(await users.removeGrant(grant.id)).toBe(false);
      expect(await users.ownerOfGrant(grant.id)).toBeNull();
      expect(await users.user(randomUUID())).toBeNull();
    });
  });

  describe("activity logs", () => {
    it("records sign-ins with the client's address, and failed ones only for real accounts", async () => {
      await runWithRequestContext({ requestId: `req-${suffix}`, ip: "203.0.113.9" }, async () => {
        await signIns.signedIn(people.lead);
        await signIns.failed(email("lead").toUpperCase());
        await signIns.failed(`nobody-${suffix}@access.klikgo.test`);
      });

      const rows = await logs.rows(
        {
          tab: "sign_ins",
          q: undefined,
          actor: undefined,
          from: since,
          to: new Date(Date.now() + 60_000),
        },
        LOG_ACTION_SETS,
        FIRST_PAGE,
      );
      const mine = rows.filter((row) => row.entityId === people.lead);
      expect(
        mine.map((row) => [row.action, row.actorId, row.actorRole, row.ip, row.level]),
      ).toEqual([
        ["auth.failed", null, null, "203.0.113.9", "warning"],
        ["auth.sign_in", people.lead, "coordinator", "203.0.113.9", "info"],
      ]);
      expect(mine[0]?.entityLabel).toBe(`Lead ${suffix}`);
      expect(rows.filter((row) => row.entityId === null)).toEqual([]);
    });

    it("filters by person, the system, search and tab, with counts and today's figures", async () => {
      const window = { from: since, to: new Date(Date.now() + 60_000) };
      const filter = { q: undefined, actor: undefined, ...window };

      const byLead = await logs.rows(
        { ...filter, tab: "all", actor: people.lead },
        LOG_ACTION_SETS,
        FIRST_PAGE,
      );
      const system = await logs.rows(
        { ...filter, tab: "all", actor: "system" },
        LOG_ACTION_SETS,
        FIRST_PAGE,
      );
      const found = await logs.rows(
        { ...filter, tab: "all", q: `Night ${suffix}` },
        LOG_ACTION_SETS,
        FIRST_PAGE,
      );
      const counts = await logs.counts(filter, LOG_ACTION_SETS);
      const stats = await logs.stats(since, LOG_ACTION_SETS);
      const actors = await logs.actors(since);

      expect(byLead.map((r) => r.action)).toEqual(["auth.sign_in"]);
      expect(system.every((r) => r.actorId === null)).toBe(true);
      expect(found.map((r) => [r.action, r.entityType, r.meta])).toEqual([
        ["role.update", "console_roles", { reason: "Test" }],
      ]);
      expect(counts.sign_ins).toBeGreaterThanOrEqual(2);
      expect(counts.changes).toBeGreaterThanOrEqual(1);
      expect(counts.all).toBeGreaterThanOrEqual(counts.sign_ins + counts.changes);
      expect(stats.events).toBeGreaterThanOrEqual(3);
      expect(stats.warnings).toBeGreaterThanOrEqual(1);
      expect(actors).toEqual(expect.arrayContaining([{ id: people.lead, name: `Lead ${suffix}` }]));
    });
  });
});
