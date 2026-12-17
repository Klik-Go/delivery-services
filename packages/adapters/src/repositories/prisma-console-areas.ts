import type {
  AreaFields,
  AreaOutline,
  AreaPatch,
  AreaState,
  ConsoleAreaFilter,
  ConsoleAreaRow,
  ConsoleAreaStats,
  IConsoleAreasQuery,
  PageWindow,
  ZoneScope,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { AreaStatus, ConsoleAreaTab, ZoneType } from "@klikgo/types";
import { equalsFilter, num, numOrNull, searchFilter, zoneFilter } from "./console-sql";

/** The area's status by the same rule as `areaStatus` in core. */
function status(today: string): Prisma.Sql {
  return Prisma.sql`case
      when z.is_active then 'live'
      when z.launches_on is not null and z.launches_on > ${today}::date then 'coming_soon'
      else 'paused'
    end`;
}

interface AreaRow {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  region: string | null;
  zone_type: ZoneType;
  status: AreaStatus;
  launches_on: string | null;
  base_fee_centavos: number;
  per_km_centavos: number;
  max_radius_km: Prisma.Decimal;
  riders_online: bigint;
  riders: bigint;
  merchants: bigint;
  coordinator_name: string | null;
}

/** Outer ring of a GeoJSON polygon, without the closing corner. */
function ring(geojson: string): [number, number][] {
  const geometry = JSON.parse(geojson) as { coordinates: [number, number][][] };
  const outer = geometry.coordinates[0] ?? [];
  return outer.slice(0, -1);
}

/**
 * Zones for the console's Allowed areas screen, with who serves each (riders online, approved
 * riders, live stores). Outlines are written as GeoJSON and checked with PostGIS before saving,
 * like the zone editor does.
 */
export class PrismaConsoleAreas implements IConsoleAreasQuery {
  constructor(private readonly prisma: PrismaClient) {}

  private base(today: string): Prisma.Sql {
    return Prisma.sql`
      select z.id, z.name, z.slug, z.city, z.region, z.zone_type::text as zone_type,
             ${status(today)} as status, to_char(z.launches_on, 'YYYY-MM-DD') as launches_on,
             z.base_fee_centavos, z.per_km_centavos, z.max_radius_km,
             coalesce(p.full_name, p.email) as coordinator_name,
             (select count(*) from public.riders r
               where r.zone_id = z.id and r.status = 'active' and r.is_online) as riders_online,
             (select count(*) from public.riders r
               where r.zone_id = z.id and r.status = 'active') as riders,
             (select count(*) from public.merchants m
               where m.zone_id = z.id and m.status = 'active') as merchants
        from public.zones z
        left join public.profiles p on p.id = z.coordinator_id`;
  }

  private where(filter: Omit<ConsoleAreaFilter, "tab" | "today">): Prisma.Sql {
    return Prisma.sql`${zoneFilter(Prisma.sql`a.id`, filter.scope)}
      and ${searchFilter(filter.q, [Prisma.sql`a.name`, Prisma.sql`a.city`])}
      and ${equalsFilter(Prisma.sql`a.region`, filter.region)}
      and ${equalsFilter(Prisma.sql`a.zone_type`, filter.zoneType)}`;
  }

  async rows(filter: ConsoleAreaFilter, window: PageWindow): Promise<ConsoleAreaRow[]> {
    const tab = filter.tab === "all" ? Prisma.sql`true` : Prisma.sql`a.status = ${filter.tab}`;
    const rows = await this.prisma.$queryRaw<AreaRow[]>`
      with a as (${this.base(filter.today)})
      select * from a
       where ${this.where(filter)} and ${tab}
       order by array_position(array['live', 'coming_soon', 'paused'], a.status), a.name, a.id
       limit ${window.limit} offset ${window.offset}`;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      city: row.city,
      region: row.region,
      zoneType: row.zone_type,
      status: row.status,
      launchesOn: row.launches_on,
      baseFeeCentavos: row.base_fee_centavos,
      perKmCentavos: row.per_km_centavos,
      maxRadiusKm: Number(row.max_radius_km),
      ridersOnline: num(row.riders_online),
      riders: num(row.riders),
      merchants: num(row.merchants),
      coordinatorName: row.coordinator_name,
    }));
  }

  async counts(filter: Omit<ConsoleAreaFilter, "tab">): Promise<Record<ConsoleAreaTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<ConsoleAreaTab, bigint>[]>`
      with a as (${this.base(filter.today)})
      select count(*) as all,
             count(*) filter (where a.status = 'live') as live,
             count(*) filter (where a.status = 'paused') as paused,
             count(*) filter (where a.status = 'coming_soon') as coming_soon
        from a
       where ${this.where(filter)}`;
    return {
      all: num(row?.all),
      live: num(row?.live),
      paused: num(row?.paused),
      coming_soon: num(row?.coming_soon),
    };
  }

  async stats(scope: ZoneScope, today: string): Promise<ConsoleAreaStats> {
    const [row] = await this.prisma.$queryRaw<
      {
        live: bigint;
        regions: bigint;
        region_names: string[] | null;
        paused: bigint;
        first_paused: string | null;
        coming_soon: bigint;
        next_launch: string | null;
        avg_fee: Prisma.Decimal | null;
        min_fee: number | null;
      }[]
    >`
      with a as (
        select z.name, z.region, z.base_fee_centavos, z.launches_on, ${status(today)} as status
          from public.zones z
         where ${zoneFilter(Prisma.sql`z.id`, scope)})
      select count(*) filter (where status = 'live') as live,
             count(distinct region) filter (where status = 'live') as regions,
             array_agg(distinct region order by region) filter (where region is not null)
               as region_names,
             count(*) filter (where status = 'paused') as paused,
             (select name from a where status = 'paused' order by name limit 1) as first_paused,
             count(*) filter (where status = 'coming_soon') as coming_soon,
             to_char(min(launches_on) filter (where status = 'coming_soon'), 'YYYY-MM-DD')
               as next_launch,
             round(avg(base_fee_centavos) filter (where status = 'live')) as avg_fee,
             min(base_fee_centavos) filter (where status = 'live') as min_fee
        from a`;
    return {
      live: num(row?.live),
      regions: num(row?.regions),
      regionNames: row?.region_names ?? [],
      paused: num(row?.paused),
      firstPaused: row?.first_paused ?? null,
      comingSoon: num(row?.coming_soon),
      nextLaunch: row?.next_launch ?? null,
      avgBaseFeeCentavos: numOrNull(row?.avg_fee),
      minBaseFeeCentavos: numOrNull(row?.min_fee),
    };
  }

  async outlines(scope: ZoneScope, today: string): Promise<AreaOutline[]> {
    const rows = await this.prisma.$queryRaw<
      { id: string; name: string; status: AreaStatus; area: string }[]
    >`
      select z.id, z.name, ${status(today)} as status,
             extensions.st_asgeojson(z.area::extensions.geometry, 6) as area
        from public.zones z
       where ${zoneFilter(Prisma.sql`z.id`, scope)}
       order by z.name`;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      status: row.status,
      ring: ring(row.area),
    }));
  }

  async area(zoneId: string): Promise<AreaState | null> {
    const [row] = await this.prisma.$queryRaw<
      {
        id: string;
        zone_type: ZoneType;
        max_radius_km: Prisma.Decimal;
        is_active: boolean;
        launches_on: string | null;
      }[]
    >`
      select id, zone_type::text as zone_type, max_radius_km, is_active,
             to_char(launches_on, 'YYYY-MM-DD') as launches_on
        from public.zones where id = ${zoneId}::uuid`;
    return row
      ? {
          id: row.id,
          zoneType: row.zone_type,
          maxRadiusKm: Number(row.max_radius_km),
          isActive: row.is_active,
          launchesOn: row.launches_on,
        }
      : null;
  }

  async create(fields: AreaFields): Promise<{ id: string } | "slug_taken" | "invalid"> {
    const first = fields.ring[0];
    if (!first) return "invalid";
    const geojson = JSON.stringify({ type: "Polygon", coordinates: [[...fields.ring, first]] });
    const [check] = await this.prisma.$queryRaw<{ valid: boolean }[]>`
      select extensions.st_isvalid(
        extensions.st_setsrid(extensions.st_geomfromgeojson(${geojson}), 4326)) as valid`;
    if (!check?.valid) return "invalid";
    const [row] = await this.prisma.$queryRaw<{ id: string }[]>`
      insert into public.zones (name, slug, city, region, zone_type, area, base_fee_centavos,
                                per_km_centavos, max_radius_km, is_active, launches_on)
      values (${fields.name}, ${fields.slug}, ${fields.city}, ${fields.region},
              ${fields.zoneType}::public.zone_type,
              extensions.st_setsrid(extensions.st_geomfromgeojson(${geojson}), 4326)::extensions.geography,
              ${fields.baseFeeCentavos}, ${fields.perKmCentavos}, ${fields.maxRadiusKm},
              ${fields.isActive}, ${fields.launchesOn}::date)
      on conflict (slug) do nothing
      returning id`;
    return row ? { id: row.id } : "slug_taken";
  }

  async update(zoneId: string, patch: AreaPatch): Promise<boolean> {
    const set = (key: string, value: unknown) => (value === undefined ? {} : { [key]: value });
    const updated = await this.prisma.zones.updateMany({
      where: { id: zoneId },
      data: {
        ...set("name", patch.name),
        ...set("city", patch.city),
        ...set("region", patch.region),
        ...set("zone_type", patch.zoneType),
        ...set("base_fee_centavos", patch.baseFeeCentavos),
        ...set("per_km_centavos", patch.perKmCentavos),
        ...set("max_radius_km", patch.maxRadiusKm),
        ...(patch.launchesOn === undefined
          ? {}
          : {
              launches_on:
                patch.launchesOn === null ? null : new Date(`${patch.launchesOn}T00:00:00Z`),
            }),
        updated_at: new Date(),
      },
    });
    return updated.count > 0;
  }

  async setStatus(zoneId: string, isActive: boolean, launchesOn: string | null): Promise<boolean> {
    const updated = await this.prisma.$executeRaw`
      update public.zones
         set is_active = ${isActive}, launches_on = ${launchesOn}::date, updated_at = now()
       where id = ${zoneId}::uuid`;
    return updated > 0;
  }
}
