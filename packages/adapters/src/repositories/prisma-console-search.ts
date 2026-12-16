import type { IConsoleSearchQuery, SearchMatch, ZoneScope } from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";

function zoneFilter(column: Prisma.Sql, scope: ZoneScope): Prisma.Sql {
  if (scope === "all") return Prisma.sql`true`;
  if (scope.length === 0) return Prisma.sql`false`;
  return Prisma.sql`${column} = any(${[...scope]}::uuid[])`;
}

/** `%term%` for ILIKE with the term's own wildcards taken literally. */
export function containsPattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * The console's global search. Every lookup is a bounded ILIKE on a name or code, narrowed to the
 * caller's zones; people are found by name only (never by phone or email), and results carry no
 * contact details.
 */
export class PrismaConsoleSearch implements IConsoleSearchQuery {
  constructor(private readonly prisma: PrismaClient) {}

  async search(input: {
    readonly term: string;
    readonly scope: ZoneScope;
    readonly staff: boolean;
    readonly promos: boolean;
    readonly limit: number;
  }): Promise<SearchMatch[]> {
    const like = containsPattern(input.term);
    const { scope, limit } = input;
    const [orders, merchants, riders, staff, promos] = await Promise.all([
      this.prisma.$queryRaw<{ id: string; title: string; detail: string }[]>`
        select o.id, o.code as title, z.name as detail
          from public.orders o join public.zones z on z.id = o.zone_id
         where o.code ilike ${like} and ${zoneFilter(Prisma.sql`o.zone_id`, scope)}
         order by o.created_at desc limit ${limit}`,
      this.prisma.$queryRaw<{ id: string; title: string; detail: string }[]>`
        select m.id, m.name as title, z.name as detail
          from public.merchants m join public.zones z on z.id = m.zone_id
         where m.name ilike ${like} and ${zoneFilter(Prisma.sql`m.zone_id`, scope)}
         order by m.name limit ${limit}`,
      this.prisma.$queryRaw<{ id: string; title: string }[]>`
        select r.id, p.full_name as title
          from public.riders r join public.profiles p on p.id = r.user_id
         where p.full_name ilike ${like} and ${zoneFilter(Prisma.sql`r.zone_id`, scope)}
         order by p.full_name limit ${limit}`,
      input.staff
        ? this.prisma.$queryRaw<{ id: string; title: string; detail: string }[]>`
            select distinct on (p.id) p.id, p.full_name as title, ur.role::text as detail
              from public.profiles p join public.user_roles ur on ur.user_id = p.id
             where ur.role in ('admin', 'coordinator') and p.full_name ilike ${like}
             order by p.id, ur.role limit ${limit}`
        : Promise.resolve([]),
      input.promos
        ? this.prisma.$queryRaw<{ id: string; title: string; active: boolean }[]>`
            select p.id, p.code as title, p.is_active as active from public.promos p
             where p.code ilike ${like} order by p.code limit ${limit}`
        : Promise.resolve([]),
    ]);
    const peopleSlots = Math.max(0, limit - riders.length);
    return [
      ...orders.map((row) => ({ kind: "order" as const, ...row })),
      ...merchants.map((row) => ({ kind: "merchant" as const, ...row })),
      ...riders.map((row) => ({ kind: "person" as const, ...row, detail: "rider" })),
      ...staff.slice(0, peopleSlots).map((row) => ({ kind: "person" as const, ...row })),
      ...promos.map((row) => ({
        kind: "promo" as const,
        id: row.id,
        title: row.title,
        detail: row.active ? "active" : "paused",
      })),
    ];
  }
}
