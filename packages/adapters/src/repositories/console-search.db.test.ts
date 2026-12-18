import { getPrismaClient } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaConsoleSearch, containsPattern } from "./prisma-console-search";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

describe("containsPattern", () => {
  it("treats the term's own wildcards literally", () => {
    expect(containsPattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
  });
});

/** Global search against the seeded database (read-only). */
describeDb("console search query (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const search = new PrismaConsoleSearch(prisma);
  let makati: string;
  let sanMarcelino: string;

  beforeAll(async () => {
    makati = (await prisma.zones.findUniqueOrThrow({ where: { slug: "makati" } })).id;
    sanMarcelino = (
      await prisma.zones.findUniqueOrThrow({ where: { slug: "san-marcelino-zambales" } })
    ).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("finds a seeded store by part of its name, in its zone only", async () => {
    const store = await prisma.merchants.findFirstOrThrow({ where: { zone_id: makati } });
    const part = store.name.slice(1, 5);

    const all = await search.search({
      term: part,
      scope: "all",
      staff: true,
      promos: true,
      limit: 5,
    });
    const mine = await search.search({
      term: part,
      scope: [makati],
      staff: false,
      promos: false,
      limit: 5,
    });
    const other = await search.search({
      term: part,
      scope: [sanMarcelino],
      staff: false,
      promos: false,
      limit: 5,
    });

    expect(all.some((m) => m.kind === "merchant" && m.id === store.id)).toBe(true);
    expect(mine.some((m) => m.id === store.id)).toBe(true);
    expect(other.some((m) => m.id === store.id)).toBe(false);
  });

  it("finds console staff only when asked, and never returns contact details", async () => {
    const admin = await prisma.user_roles.findFirstOrThrow({
      where: { role: "admin" },
      include: { profiles_user_roles_user_idToprofiles: true },
    });
    const name = admin.profiles_user_roles_user_idToprofiles.full_name ?? "";
    expect(name.length).toBeGreaterThan(1);
    const term = name.slice(0, 4);

    const withStaff = await search.search({
      term,
      scope: "all",
      staff: true,
      promos: false,
      limit: 5,
    });
    const without = await search.search({
      term,
      scope: "all",
      staff: false,
      promos: false,
      limit: 5,
    });

    expect(withStaff.some((m) => m.kind === "person" && m.detail === "admin")).toBe(true);
    expect(without.some((m) => m.kind === "person" && m.detail === "admin")).toBe(false);
    for (const match of withStaff)
      expect(Object.keys(match).sort()).toEqual(["detail", "id", "kind", "title"]);
  });

  it("matches a literal percent sign instead of everything", async () => {
    const matches = await search.search({
      term: "%%",
      scope: "all",
      staff: true,
      promos: true,
      limit: 5,
    });
    expect(matches).toEqual([]);
  });
});
