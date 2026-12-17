import { randomUUID } from "node:crypto";
import { manilaDate, manilaMidnight, manilaMonthStart } from "@klikgo/core";
import { getPrismaClient } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaAuditLog } from "./prisma-ops-repositories";
import { PrismaConsoleAreas } from "./prisma-console-areas";
import { PrismaConsolePromos } from "./prisma-console-promos";
import { PrismaConsoleTags } from "./prisma-console-tags";
import { PrismaEntityActivity } from "./prisma-entity-activity";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

const ADMIN = "5eed0000-0000-4000-8000-0000000000a1";
const FIRST_PAGE = { offset: 0, limit: 20 };
const SQUARE: [number, number][] = [
  [100.01, 1.01],
  [100.02, 1.01],
  [100.02, 1.02],
  [100.01, 1.02],
];

/**
 * The catalog and coverage read models against the seeded database (seed tags, KAINTAYO and
 * LIBREHATID, the Makati launch zone). Rows this file adds carry a random suffix and are removed
 * afterwards (the audit row stays: the log is append-only); the zone it adds sits far from every
 * real one.
 */
describeDb("console catalog and coverage (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const tags = new PrismaConsoleTags(prisma);
  const promos = new PrismaConsolePromos(prisma);
  const areas = new PrismaConsoleAreas(prisma);
  const activity = new PrismaEntityActivity(prisma);
  const audit = new PrismaAuditLog(prisma);
  const now = new Date();
  const today = manilaDate(now);
  const suffix = randomUUID().slice(0, 6);
  const created: { tags: string[]; promos: string[]; zones: string[] } = {
    tags: [],
    promos: [],
    zones: [],
  };

  beforeAll(async () => {
    const promo = await prisma.promos.create({
      data: {
        code: `TEST${suffix.toUpperCase()}`,
        type: "percent_off",
        discount_bps: 1500,
        max_discount_centavos: 15000,
        starts_at: new Date(now.getTime() + 86_400_000),
        ends_at: new Date(now.getTime() + 3 * 86_400_000),
        max_redemptions: 3000,
      },
    });
    created.promos.push(promo.id);
  });

  afterAll(async () => {
    await prisma.menu_item_tags.deleteMany({ where: { tag_id: { in: created.tags } } });
    await prisma.product_tags.deleteMany({ where: { id: { in: created.tags } } });
    await prisma.promos.deleteMany({ where: { id: { in: created.promos } } });
    await prisma.zones.deleteMany({ where: { id: { in: created.zones } } });
  });

  describe("product tags", () => {
    it("lists the seed tags with how many products and stores use each, busiest first", async () => {
      const rows = await tags.rows({ tab: "all", q: undefined, visibility: undefined }, FIRST_PAGE);
      const filipino = rows.find((row) => row.slug === "filipino");
      expect(rows[0]?.slug).toBe("filipino");
      expect(filipino).toMatchObject({ type: "cuisine", products: 5, merchants: 3 });
    });

    it("counts by type, finds hidden ones and computes the headline figures", async () => {
      const counts = await tags.counts({ q: undefined, visibility: undefined });
      const hidden = await tags.rows(
        { tab: "badge", q: undefined, visibility: "hidden" },
        FIRST_PAGE,
      );
      const stats = await tags.stats(manilaMonthStart(now));
      expect(counts).toMatchObject({ cuisine: 1, dietary: 1, badge: 2, archived: 0 });
      expect(hidden.map((row) => row.slug)).toEqual(["holiday-bundle"]);
      expect(stats).toMatchObject({
        taggedProducts: 9,
        hidden: 1,
        mostUsed: { name: "Filipino", products: 5 },
      });
      expect(stats.allProducts).toBeGreaterThanOrEqual(23);
    });

    it("creates, renames, refuses a taken slug, archives and restores", async () => {
      const id = await tags.create(
        {
          name: "Test halal",
          slug: `test-halal-${suffix}`,
          type: "dietary",
          color: "green",
          isVisible: true,
          description: null,
        },
        ADMIN,
      );
      expect(id).not.toBeNull();
      created.tags.push(id ?? "");
      const duplicate = await tags.create(
        {
          name: "Again",
          slug: `test-halal-${suffix}`,
          type: "dietary",
          color: "green",
          isVisible: true,
          description: null,
        },
        ADMIN,
      );

      expect(duplicate).toBeNull();
      expect(await tags.update(id ?? "", { name: "Halal certified" })).toBe("ok");
      expect(await tags.update(id ?? "", { slug: "filipino" })).toBe("slug_taken");
      expect(await tags.update(randomUUID(), { name: "Nobody" })).toBe("missing");
      expect(await tags.setArchived(id ?? "", true)).toBe(true);
      expect(await tags.tag(id ?? "")).toMatchObject({ name: "Halal certified", archived: true });
      const archived = await tags.rows(
        { tab: "archived", q: suffix, visibility: undefined },
        FIRST_PAGE,
      );
      expect(archived.map((row) => row.id)).toEqual([id]);
      await tags.setArchived(id ?? "", false);
      expect((await tags.tag(id ?? ""))?.archived).toBe(false);
    });
  });

  describe("promo codes", () => {
    it("reads seed codes as active and a future code as scheduled, with filters", async () => {
      const filter = { q: undefined, zoneId: undefined, discount: undefined, now };
      const all = await promos.rows({ ...filter, tab: "all" }, FIRST_PAGE);
      const scheduled = await promos.rows({ ...filter, tab: "scheduled" }, FIRST_PAGE);
      const free = await promos.rows(
        { ...filter, tab: "all", discount: "free_delivery" },
        FIRST_PAGE,
      );
      expect(all.find((row) => row.code === "KAINTAYO")).toMatchObject({
        status: "active",
        zoneName: "Makati City",
        redemptions: 0,
      });
      expect(scheduled.map((row) => row.code)).toContain(`TEST${suffix.toUpperCase()}`);
      // Other suites (BDD, demo data) may add free-delivery codes; the filter must keep only them.
      expect(free.map((row) => row.code)).toContain("LIBREHATID");
      expect(new Set(free.map((row) => row.type))).toEqual(new Set(["free_delivery"]));
      const counts = await promos.counts(filter);
      expect(counts.all).toBe(counts.active + counts.scheduled + counts.paused + counts.expired);
    });

    it("edits, pauses and reads the code back; stats add up", async () => {
      const id = created.promos[0] ?? "";
      expect(
        await promos.update(id, { maxRedemptions: 5000, description: "Christmas Eve only" }),
      ).toBe(true);
      expect(await promos.setActive(id, false)).toBe(true);
      const state = await promos.promo(id);
      const stats = await promos.stats(now, manilaMidnight(now));
      expect(state).toMatchObject({ isActive: false, maxRedemptions: 5000, type: "percent_off" });
      expect(stats.active).toBeGreaterThanOrEqual(2);
      expect(stats.redemptionsToday).toBeGreaterThanOrEqual(0);
      expect(await promos.zoneExists(randomUUID())).toBe(false);
      expect(await promos.promo(randomUUID())).toBeNull();
    });
  });

  describe("allowed areas", () => {
    it("lists the launch zones with their city, region and who serves them", async () => {
      const rows = await areas.rows(
        { scope: "all", tab: "live", q: "makati", region: undefined, zoneType: undefined, today },
        FIRST_PAGE,
      );
      expect(rows[0]).toMatchObject({
        name: "Makati City",
        city: "Makati City",
        region: "Metro Manila",
        status: "live",
        ridersOnline: 2,
      });
      expect(rows[0]?.merchants).toBeGreaterThanOrEqual(4);
    });

    it("adds an area as coming soon, edits it, pauses it and logs activity", async () => {
      const launch = manilaDate(new Date(now.getTime() + 10 * 86_400_000));
      const result = await areas.create({
        name: `Test area ${suffix}`,
        slug: `test-area-${suffix}`,
        city: "Test City",
        region: "Test Region",
        zoneType: "barangay",
        baseFeeCentavos: 3500,
        perKmCentavos: 800,
        maxRadiusKm: 4,
        isActive: false,
        launchesOn: launch,
        ring: SQUARE,
      });
      if (typeof result === "string") throw new Error(result);
      created.zones.push(result.id);
      const again = await areas.create({
        name: "Again",
        slug: `test-area-${suffix}`,
        city: "Test City",
        region: "Test Region",
        zoneType: "barangay",
        baseFeeCentavos: 3500,
        perKmCentavos: 800,
        maxRadiusKm: 4,
        isActive: false,
        launchesOn: null,
        ring: SQUARE,
      });
      const bowtie = await areas.create({
        name: "Bowtie",
        slug: `bowtie-${suffix}`,
        city: "Test City",
        region: "Test Region",
        zoneType: "barangay",
        baseFeeCentavos: 3500,
        perKmCentavos: 800,
        maxRadiusKm: 4,
        isActive: false,
        launchesOn: null,
        ring: [
          [100.01, 1.01],
          [100.02, 1.02],
          [100.02, 1.01],
          [100.01, 1.02],
        ],
      });

      expect(again).toBe("slug_taken");
      expect(bowtie).toBe("invalid");
      expect(await areas.area(result.id)).toMatchObject({ isActive: false, launchesOn: launch });
      const soon = await areas.rows(
        {
          scope: [result.id],
          tab: "coming_soon",
          q: undefined,
          region: "Test Region",
          zoneType: "barangay",
          today,
        },
        FIRST_PAGE,
      );
      expect(soon.map((row) => row.id)).toEqual([result.id]);

      expect(await areas.update(result.id, { baseFeeCentavos: 4000, launchesOn: null })).toBe(true);
      expect(await areas.setStatus(result.id, false, null)).toBe(true);
      const counts = await areas.counts({
        scope: [result.id],
        q: undefined,
        region: undefined,
        zoneType: undefined,
        today,
      });
      const stats = await areas.stats([result.id], today);
      const [outline] = await areas.outlines([result.id], today);
      expect(counts).toEqual({ all: 1, live: 0, paused: 1, coming_soon: 0 });
      expect(stats).toMatchObject({
        paused: 1,
        firstPaused: `Test area ${suffix}`,
        live: 0,
        regionNames: ["Test Region"],
      });
      expect(outline?.ring).toHaveLength(4);
      expect(outline?.status).toBe("paused");

      await audit.record({
        actorId: ADMIN,
        actorRole: "admin",
        action: "zone.pause",
        entityType: "zones",
        entityId: result.id,
        meta: { reason: "Testing the pause" },
      });
      const [entry] = await activity.recent("zones", result.id, 10);
      expect(entry).toMatchObject({ action: "zone.pause", reason: "Testing the pause" });
      expect(entry?.actorName).not.toBeNull();
    });
  });
});
