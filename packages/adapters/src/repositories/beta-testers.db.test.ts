import { getPrismaClient } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaBetaListSwitch, PrismaBetaTesterRepository } from "./prisma-beta-testers";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

const ADMIN = "5eed0000-0000-4000-8000-0000000000a1";
const CARMEN_PHONE = "+639170000031";
// Numbers no seed account uses.
const NEW_PHONE = "+639950000101";
const OTHER_PHONE = "+639950000102";
const TEST_PHONES = [CARMEN_PHONE, NEW_PHONE, OTHER_PHONE];

/** The beta list (Phase 14.11) against the seeded local database. */
describeDb("beta tester repository (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const testers = new PrismaBetaTesterRepository(prisma);

  const clear = () => prisma.beta_testers.deleteMany({ where: { phone: { in: TEST_PHONES } } });
  beforeAll(clear);
  afterAll(async () => {
    await clear();
    await prisma.feature_flags.update({
      where: { key: "beta_list_only" },
      data: { enabled: false },
    });
  });

  it("adds numbers, says which have an account, and lists them newest first", async () => {
    const carmen = await testers.add({ phone: CARMEN_PHONE, note: "Carmen", addedBy: ADMIN });
    expect(carmen).toMatchObject({
      phone: CARMEN_PHONE,
      note: "Carmen",
      addedByName: "Ada Admin",
      hasAccount: true,
      customerName: "Carmen Customer",
    });
    const fresh = await testers.add({ phone: NEW_PHONE, note: null, addedBy: ADMIN });
    expect(fresh).toMatchObject({ phone: NEW_PHONE, hasAccount: false, customerName: null });

    const listed = (await testers.listed()).filter((row) => TEST_PHONES.includes(row.phone));
    expect(listed.map((row) => row.phone)).toEqual([NEW_PHONE, CARMEN_PHONE]);
    expect(await testers.isListed(CARMEN_PHONE)).toBe(true);
    expect(await testers.isListed(OTHER_PHONE)).toBe(false);
  });

  it("keeps a number on the list once, and the database refuses a second active row", async () => {
    expect(await testers.add({ phone: CARMEN_PHONE, note: null, addedBy: ADMIN })).toBeNull();
    await expect(
      prisma.beta_testers.create({ data: { phone: CARMEN_PHONE, added_by: ADMIN } }),
    ).rejects.toThrow();
  });

  it("offers customers who are not on the list, never riders or staff", async () => {
    const unlisted = await testers.unlistedCustomers(500);
    const phones = unlisted.map((row) => row.phone);
    expect(phones).toContain("+639170000032"); // Diego, a customer
    expect(phones).not.toContain(CARMEN_PHONE); // already on the list
    expect(phones).not.toContain("+639170000001"); // the admin
    expect(phones).not.toContain("+639170000021"); // a rider
    expect(phones).not.toContain("+639170000011"); // a store owner
  });

  it("removes a number from the list, keeps the row, and lets it be added again", async () => {
    const row = await prisma.beta_testers.findFirstOrThrow({
      where: { phone: NEW_PHONE, removed_at: null },
    });
    const at = new Date("2026-12-19T02:00:00Z");
    expect(await testers.remove(row.id, ADMIN, at)).toEqual({ phone: NEW_PHONE });
    expect(await testers.remove(row.id, ADMIN, at)).toBeNull();
    expect(await testers.isListed(NEW_PHONE)).toBe(false);
    const kept = await prisma.beta_testers.findUniqueOrThrow({ where: { id: row.id } });
    expect(kept).toMatchObject({ removed_at: at, removed_by: ADMIN });
    expect(await testers.add({ phone: NEW_PHONE, note: null, addedBy: ADMIN })).not.toBeNull();
  });

  it("refuses a number that is not a Philippine mobile", async () => {
    await expect(
      prisma.beta_testers.create({ data: { phone: "+6328123456", added_by: ADMIN } }),
    ).rejects.toThrow();
  });

  it("reads the switch, off at first, and sees a change once its cache is dropped", async () => {
    const listSwitch = new PrismaBetaListSwitch(prisma);
    expect(await listSwitch.isOn()).toBe(false);
    await prisma.feature_flags.update({
      where: { key: "beta_list_only" },
      data: { enabled: true },
    });
    expect(await listSwitch.isOn()).toBe(false); // cached
    listSwitch.forget();
    expect(await listSwitch.isOn()).toBe(true);
  });
});
