import type {
  ConsoleRiderFilter,
  ConsoleRiderRow,
  ConsoleRiderStats,
  IConsoleRidersQuery,
  PageWindow,
  RiderDocumentsState,
  RiderProfilePatch,
  ZoneScope,
} from "@klikgo/core";
import { REQUIRED_KYC_DOCUMENTS } from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { ConsoleRiderTab, VehicleType } from "@klikgo/types";
import { equalsFilter, num, numOrNull, searchFilter, zoneFilter } from "./console-sql";

const TWO_DAYS_MS = 2 * 86_400_000;

function tabFilter(tab: ConsoleRiderTab): Prisma.Sql {
  switch (tab) {
    case "all":
      return Prisma.sql`true`;
    case "online":
      return Prisma.sql`r.status = 'active' and r.is_online`;
    case "pending":
      return Prisma.sql`r.status = 'pending_kyc'`;
    case "suspended":
      return Prisma.sql`r.status = 'suspended'`;
  }
}

interface RiderRow {
  id: string;
  name: string | null;
  phone: string | null;
  zone_id: string;
  zone_name: string;
  vehicle_type: VehicleType;
  plate_no: string | null;
  status: ConsoleRiderRow["status"];
  is_online: boolean;
  on_delivery: boolean;
  rating_avg: Prisma.Decimal;
  rating_count: number;
  deliveries_today: bigint;
  docs_present: bigint;
  docs_rejected: bigint;
  docs_pending: bigint;
  created_at: Date;
}

/** The worst state among the latest of each required document. */
function documentsState(row: RiderRow): RiderDocumentsState {
  if (num(row.docs_rejected) > 0) return "rejected";
  if (num(row.docs_present) < REQUIRED_KYC_DOCUMENTS.length) return "missing";
  if (num(row.docs_pending) > 0) return "pending";
  return "verified";
}

/**
 * The fleet for the console's Riders screen. Document states use each type's latest upload (the
 * same rule as the KYC review). Searches name, phone and plate; the phone is shown to staff who
 * run the rider's zone, as on the KYC queue.
 */
export class PrismaConsoleRiders implements IConsoleRidersQuery {
  constructor(private readonly prisma: PrismaClient) {}

  private readonly from = Prisma.sql`
    from public.riders r
    join public.profiles p on p.id = r.user_id
    join public.zones z on z.id = r.zone_id`;

  private where(filter: Omit<ConsoleRiderFilter, "tab">): Prisma.Sql {
    return Prisma.sql`${zoneFilter(Prisma.sql`r.zone_id`, filter.scope)}
      and ${equalsFilter(Prisma.sql`r.vehicle_type`, filter.vehicle)}
      and ${searchFilter(filter.q, [Prisma.sql`p.full_name`, Prisma.sql`p.phone`, Prisma.sql`r.plate_no`])}`;
  }

  async rows(filter: ConsoleRiderFilter, window: PageWindow): Promise<ConsoleRiderRow[]> {
    const rows = await this.prisma.$queryRaw<RiderRow[]>`
      select r.id, p.full_name as name, p.phone, r.zone_id, z.name as zone_name,
             r.vehicle_type::text as vehicle_type, r.plate_no, r.status::text as status,
             r.is_online, r.rating_avg, r.rating_count, r.created_at,
             exists (select 1 from public.orders o
                      where o.rider_id = r.id
                        and o.status in ('accepted', 'preparing', 'ready', 'picked_up'))
               as on_delivery,
             (select count(*) from public.orders o
               where o.rider_id = r.id and o.delivered_at >= ${filter.todayStart})
               as deliveries_today,
             count(d.id) as docs_present,
             count(d.id) filter (where d.status = 'rejected') as docs_rejected,
             count(d.id) filter (where d.status = 'pending') as docs_pending
        ${this.from}
        left join lateral (
          select distinct on (k.type) k.id, k.status
            from public.rider_kyc_documents k
           where k.rider_id = r.id
           order by k.type, k.created_at desc
        ) d on true
       where ${this.where(filter)} and ${tabFilter(filter.tab)}
       group by r.id, p.full_name, p.phone, z.name
       order by (r.status = 'pending_kyc') desc, p.full_name nulls last, r.id
       limit ${window.limit} offset ${window.offset}`;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      zoneId: row.zone_id,
      zoneName: row.zone_name,
      vehicleType: row.vehicle_type,
      plateNo: row.plate_no,
      status: row.status,
      isOnline: row.is_online,
      onDelivery: row.on_delivery,
      ratingAvg: Number(row.rating_avg),
      ratingCount: row.rating_count,
      deliveriesToday: num(row.deliveries_today),
      documents: documentsState(row),
      appliedAt: row.created_at,
    }));
  }

  async counts(filter: Omit<ConsoleRiderFilter, "tab">): Promise<Record<ConsoleRiderTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<ConsoleRiderTab, bigint>[]>`
      select count(*) as all,
             count(*) filter (where ${tabFilter("online")}) as online,
             count(*) filter (where ${tabFilter("pending")}) as pending,
             count(*) filter (where ${tabFilter("suspended")}) as suspended
        ${this.from}
       where ${this.where(filter)}`;
    return {
      all: num(row?.all),
      online: num(row?.online),
      pending: num(row?.pending),
      suspended: num(row?.suspended),
    };
  }

  async stats(scope: ZoneScope, now: Date): Promise<ConsoleRiderStats> {
    const [row] = await this.prisma.$queryRaw<
      {
        online: bigint;
        active: bigint;
        pending: bigint;
        pending_old: bigint;
        to_review: bigint;
        rating: number | null;
        ratings: bigint | null;
      }[]
    >`
      select count(*) filter (where r.status = 'active' and r.is_online) as online,
             count(*) filter (where r.status = 'active') as active,
             count(*) filter (where r.status = 'pending_kyc') as pending,
             count(*) filter (where r.status = 'pending_kyc'
                                and r.created_at < ${new Date(now.getTime() - TWO_DAYS_MS)})
               as pending_old,
             (select count(*) from public.rider_kyc_documents k
                join public.riders kr on kr.id = k.rider_id
               where k.status = 'pending' and ${zoneFilter(Prisma.sql`kr.zone_id`, scope)})
               as to_review,
             (sum(r.rating_avg * r.rating_count) / nullif(sum(r.rating_count), 0))::float8
               as rating,
             sum(r.rating_count) as ratings
        from public.riders r
       where ${zoneFilter(Prisma.sql`r.zone_id`, scope)}`;
    const rating = numOrNull(row?.rating);
    return {
      online: num(row?.online),
      active: num(row?.active),
      pending: num(row?.pending),
      pendingOverTwoDays: num(row?.pending_old),
      documentsToReview: num(row?.to_review),
      avgRating: rating === null ? null : Math.round(rating * 10) / 10,
      ratings: num(row?.ratings),
    };
  }

  async rider(riderId: string): Promise<{ zoneId: string; activeOrderId: string | null } | null> {
    const [row] = await this.prisma.$queryRaw<
      { zone_id: string; active_order_id: string | null }[]
    >`
      select r.zone_id,
             (select o.id from public.orders o
               where o.rider_id = r.id and o.status in ('accepted', 'preparing', 'ready', 'picked_up')
               limit 1) as active_order_id
        from public.riders r where r.id = ${riderId}::uuid`;
    return row ? { zoneId: row.zone_id, activeOrderId: row.active_order_id } : null;
  }

  async updateProfile(riderId: string, patch: RiderProfilePatch): Promise<boolean> {
    const result = await this.prisma.riders.updateMany({
      where: { id: riderId },
      data: {
        ...(patch.vehicleType === undefined ? {} : { vehicle_type: patch.vehicleType }),
        ...(patch.plateNo === undefined ? {} : { plate_no: patch.plateNo }),
        ...(patch.zoneId === undefined ? {} : { zone_id: patch.zoneId }),
      },
    });
    return result.count === 1;
  }

  async userIdByPhone(phone: string): Promise<string | null> {
    const profile = await this.prisma.profiles.findFirst({
      where: { phone, status: "active" },
      select: { id: true },
    });
    return profile?.id ?? null;
  }
}
