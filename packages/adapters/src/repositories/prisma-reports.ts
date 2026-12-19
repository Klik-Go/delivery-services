import type {
  DueReportSchedule,
  IReportData,
  IReportDirectory,
  IReportRuns,
  IReportSchedules,
  NewReportRun,
  ReportPerson,
  ReportQuery,
  ReportRow,
  ReportRunOutcome,
  ReportRunRecord,
  ReportRunStats,
  ReportScheduleFields,
  ReportScheduleRecord,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { ReportFormat, ReportFrequency, ReportKind, ReportRunStatus } from "@klikgo/types";
import { num } from "./console-sql";

/*
 * Scheduled reports (Phase 14.2e): the schedules and their runs, the people a report can go to,
 * and the six read models behind the reports. Only the server writes these tables (RLS lets
 * admins read them); the background job claims due schedules with FOR UPDATE SKIP LOCKED so two
 * workers never make the same report.
 */

function isNameTaken(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return text.includes("report_schedules_name_key");
}

const day = (value: Date): string => value.toISOString().slice(0, 10);

interface ScheduleRow {
  id: string;
  name: string;
  kind: ReportKind;
  format: ReportFormat;
  frequency: ReportFrequency;
  weekday: number | null;
  month_day: number | null;
  hour: number;
  zone_id: string | null;
  zone_name: string | null;
  recipients: { id: string; name: string }[] | null;
  next_run_at: Date;
  paused_at: Date | null;
  stopped_at: Date | null;
  created_at: Date;
  last_run_id: string | null;
  last_run_status: ReportRunStatus | null;
  last_run_at: Date | null;
}

const SCHEDULE_SELECT = Prisma.sql`
  select s.id, s.name, s.kind::text as kind, s.format::text as format,
         s.frequency::text as frequency, s.weekday, s.month_day, s.hour, s.zone_id,
         z.name as zone_name,
         (select json_agg(json_build_object('id', p.id,
                   'name', coalesce(nullif(btrim(p.full_name), ''), p.email, 'Admin'))
                   order by r.ord)
            from unnest(s.recipients) with ordinality as r(id, ord)
            join public.profiles p on p.id = r.id) as recipients,
         s.next_run_at, s.paused_at, s.stopped_at, s.created_at,
         lr.id as last_run_id, lr.status::text as last_run_status, lr.started_at as last_run_at
    from public.report_schedules s
    left join public.zones z on z.id = s.zone_id
    left join lateral (
      select rr.id, rr.status, rr.started_at from public.report_runs rr
       where rr.schedule_id = s.id order by rr.started_at desc limit 1
    ) lr on true`;

function toSchedule(row: ScheduleRow): ReportScheduleRecord {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    format: row.format,
    frequency: row.frequency,
    weekday: row.weekday,
    monthDay: row.month_day,
    hour: row.hour,
    zoneId: row.zone_id,
    zoneName: row.zone_name,
    recipients: row.recipients ?? [],
    nextRunAt: row.next_run_at,
    pausedAt: row.paused_at,
    stoppedAt: row.stopped_at,
    createdAt: row.created_at,
    lastRun:
      row.last_run_id && row.last_run_status && row.last_run_at
        ? { id: row.last_run_id, status: row.last_run_status, startedAt: row.last_run_at }
        : null,
  };
}

/** The report_schedules table. */
export class PrismaReportSchedules implements IReportSchedules {
  constructor(private readonly prisma: PrismaClient) {}

  async all(): Promise<ReportScheduleRecord[]> {
    const rows = await this.prisma.$queryRaw<
      ScheduleRow[]
    >`${SCHEDULE_SELECT} order by s.created_at`;
    return rows.map(toSchedule);
  }

  async get(id: string): Promise<ReportScheduleRecord | null> {
    const rows = await this.prisma.$queryRaw<ScheduleRow[]>`${SCHEDULE_SELECT}
      where s.id = ${id}::uuid`;
    return rows[0] ? toSchedule(rows[0]) : null;
  }

  async create(
    fields: ReportScheduleFields,
    createdBy: string,
  ): Promise<{ readonly id: string } | "name_taken"> {
    try {
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        insert into public.report_schedules
          (name, kind, format, frequency, weekday, month_day, hour, zone_id, recipients,
           next_run_at, paused_at, created_by)
        values (${fields.name}, ${fields.kind}::public.report_kind,
                ${fields.format}::public.report_format,
                ${fields.frequency}::public.report_frequency, ${fields.weekday},
                ${fields.monthDay}, ${fields.hour}, ${fields.zoneId}::uuid,
                ${[...fields.recipients]}::uuid[], ${fields.nextRunAt}, ${fields.pausedAt},
                ${createdBy}::uuid)
        returning id`;
      const row = rows[0];
      if (!row) throw new Error("report_schedules insert returned no row");
      return { id: row.id };
    } catch (error) {
      if (isNameTaken(error)) return "name_taken";
      throw error;
    }
  }

  async update(id: string, fields: ReportScheduleFields): Promise<"ok" | "name_taken"> {
    try {
      await this.prisma.$executeRaw`
        update public.report_schedules
           set name = ${fields.name}, kind = ${fields.kind}::public.report_kind,
               format = ${fields.format}::public.report_format,
               frequency = ${fields.frequency}::public.report_frequency,
               weekday = ${fields.weekday}, month_day = ${fields.monthDay}, hour = ${fields.hour},
               zone_id = ${fields.zoneId}::uuid, recipients = ${[...fields.recipients]}::uuid[],
               next_run_at = ${fields.nextRunAt}, paused_at = ${fields.pausedAt}
         where id = ${id}::uuid`;
      return "ok";
    } catch (error) {
      if (isNameTaken(error)) return "name_taken";
      throw error;
    }
  }

  async stop(id: string, at: Date): Promise<void> {
    await this.prisma.$executeRaw`
      update public.report_schedules set stopped_at = ${at}
       where id = ${id}::uuid and stopped_at is null`;
  }

  async restore(id: string, nextRunAt: Date): Promise<"ok" | "name_taken"> {
    try {
      await this.prisma.$executeRaw`
        update public.report_schedules set stopped_at = null, next_run_at = ${nextRunAt}
         where id = ${id}::uuid`;
      return "ok";
    } catch (error) {
      if (isNameTaken(error)) return "name_taken";
      throw error;
    }
  }

  async claimDue(now: Date, leaseUntil: Date, limit: number): Promise<DueReportSchedule[]> {
    const claimed = await this.prisma.$queryRaw<{ id: string; due_at: Date }[]>`
      with due as (
        select id, next_run_at from public.report_schedules
         where stopped_at is null and paused_at is null and next_run_at <= ${now}
         order by next_run_at
         limit ${limit}
         for update skip locked
      )
      update public.report_schedules s set next_run_at = ${leaseUntil}
        from due where s.id = due.id
      returning s.id, due.next_run_at as due_at`;
    if (claimed.length === 0) return [];
    const rows = await this.prisma.$queryRaw<ScheduleRow[]>`${SCHEDULE_SELECT}
      where s.id = any(${claimed.map((c) => c.id)}::uuid[])`;
    const byId = new Map(rows.map((row) => [row.id, toSchedule(row)]));
    return claimed
      .sort((a, b) => a.due_at.getTime() - b.due_at.getTime())
      .flatMap((c) => {
        const schedule = byId.get(c.id);
        return schedule ? [{ schedule, dueAt: c.due_at }] : [];
      });
  }

  async setNextRun(id: string, at: Date): Promise<void> {
    await this.prisma.$executeRaw`
      update public.report_schedules set next_run_at = ${at} where id = ${id}::uuid`;
  }
}

interface RunRow {
  id: string;
  schedule_id: string | null;
  kind: ReportKind;
  format: ReportFormat;
  zone_id: string | null;
  period_start: Date;
  period_end: Date;
  status: ReportRunStatus;
  row_count: number | null;
  recipient_count: number;
  error: string | null;
  requested_by_name: string | null;
  started_at: Date;
  finished_at: Date | null;
  file_path: string | null;
}

const RUN_SELECT = Prisma.sql`
  select r.id, r.schedule_id, r.kind::text as kind, r.format::text as format, r.zone_id,
         r.period_start, r.period_end, r.status::text as status, r.row_count, r.recipient_count,
         r.error, coalesce(nullif(btrim(p.full_name), ''), p.email) as requested_by_name,
         r.started_at, r.finished_at, r.file_path
    from public.report_runs r
    left join public.profiles p on p.id = r.requested_by`;

function toRun(row: RunRow): ReportRunRecord {
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    kind: row.kind,
    format: row.format,
    zoneId: row.zone_id,
    period: { from: day(row.period_start), to: day(row.period_end) },
    status: row.status,
    rowCount: row.row_count,
    recipientCount: row.recipient_count,
    error: row.error,
    requestedByName: row.requested_by_name,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    filePath: row.file_path,
  };
}

/** The report_runs table: one row per file made, kept after the file is purged. */
export class PrismaReportRuns implements IReportRuns {
  constructor(private readonly prisma: PrismaClient) {}

  async start(run: NewReportRun): Promise<string> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      insert into public.report_runs
        (schedule_id, kind, format, zone_id, period_start, period_end, requested_by, started_at)
      values (${run.scheduleId}::uuid, ${run.kind}::public.report_kind,
              ${run.format}::public.report_format, ${run.zoneId}::uuid,
              ${run.period.from}::date, ${run.period.to}::date, ${run.requestedBy}::uuid,
              ${run.startedAt})
      returning id`;
    const row = rows[0];
    if (!row) throw new Error("report_runs insert returned no row");
    return row.id;
  }

  async finish(id: string, outcome: ReportRunOutcome, at: Date): Promise<void> {
    if (outcome.status === "delivered") {
      await this.prisma.$executeRaw`
        update public.report_runs
           set status = 'delivered', row_count = ${outcome.rowCount},
               file_path = ${outcome.filePath}, byte_size = ${outcome.byteSize},
               recipient_count = ${outcome.recipientCount}, finished_at = ${at}
         where id = ${id}::uuid`;
      return;
    }
    await this.prisma.$executeRaw`
      update public.report_runs
         set status = 'failed', error = ${outcome.error.slice(0, 120)}, finished_at = ${at}
       where id = ${id}::uuid`;
  }

  async get(id: string): Promise<ReportRunRecord | null> {
    const rows = await this.prisma.$queryRaw<RunRow[]>`${RUN_SELECT} where r.id = ${id}::uuid`;
    return rows[0] ? toRun(rows[0]) : null;
  }

  async recent(scheduleId: string, limit: number): Promise<ReportRunRecord[]> {
    const rows = await this.prisma.$queryRaw<RunRow[]>`${RUN_SELECT}
      where r.schedule_id = ${scheduleId}::uuid
      order by r.started_at desc, r.id
      limit ${limit}`;
    return rows.map(toRun);
  }

  async stats(bounds: {
    readonly monthStart: Date;
    readonly lastMonthStart: Date;
    readonly dayStart: Date;
  }): Promise<ReportRunStats> {
    const [counts] = await this.prisma.$queryRaw<
      { this_month: bigint; last_month: bigint; scheduled_today: bigint; failed: bigint }[]
    >`
      select count(*) filter (where started_at >= ${bounds.monthStart}) as this_month,
             count(*) filter (where started_at >= ${bounds.lastMonthStart}
                                and started_at < ${bounds.monthStart}) as last_month,
             count(*) filter (where started_at >= ${bounds.dayStart}
                                and schedule_id is not null) as scheduled_today,
             count(*) filter (where started_at >= ${bounds.monthStart}
                                and status = 'failed') as failed
        from public.report_runs
       where started_at >= ${bounds.lastMonthStart}`;
    const [lastFailed] = await this.prisma.$queryRaw<
      { name: string | null; kind: ReportKind; at: Date }[]
    >`
      select s.name, r.kind::text as kind, r.started_at as at
        from public.report_runs r
        left join public.report_schedules s on s.id = r.schedule_id
       where r.status = 'failed' and r.started_at >= ${bounds.monthStart}
       order by r.started_at desc limit 1`;
    const [mostUsed] = await this.prisma.$queryRaw<{ kind: ReportKind; runs: bigint }[]>`
      select kind::text as kind, count(*) as runs from public.report_runs
       where started_at >= ${bounds.monthStart}
       group by kind order by count(*) desc, kind limit 1`;
    return {
      thisMonth: num(counts?.this_month),
      lastMonth: num(counts?.last_month),
      scheduledToday: num(counts?.scheduled_today),
      failedThisMonth: num(counts?.failed),
      lastFailed: lastFailed
        ? { name: lastFailed.name ?? lastFailed.kind, at: lastFailed.at }
        : null,
      mostUsed: mostUsed ? { kind: mostUsed.kind, runs: num(mostUsed.runs) } : null,
    };
  }

  async withFilesBefore(before: Date, limit: number): Promise<{ id: string; filePath: string }[]> {
    const rows = await this.prisma.$queryRaw<{ id: string; file_path: string }[]>`
      select id, file_path from public.report_runs
       where file_path is not null and finished_at < ${before}
       order by finished_at limit ${limit}`;
    return rows.map((row) => ({ id: row.id, filePath: row.file_path }));
  }

  async clearFile(id: string): Promise<void> {
    await this.prisma.$executeRaw`
      update public.report_runs set file_path = null where id = ${id}::uuid`;
  }
}

/** Who a report can go to, and area names. */
export class PrismaReportDirectory implements IReportDirectory {
  constructor(private readonly prisma: PrismaClient) {}

  async recipients(): Promise<ReportPerson[]> {
    // Full admins, and admins whose console role keeps reports.view; active accounts only.
    return this.prisma.$queryRaw<ReportPerson[]>`
      select distinct p.id, coalesce(nullif(btrim(p.full_name), ''), p.email, 'Admin') as name
        from public.user_roles ur
        join public.profiles p on p.id = ur.user_id
        left join public.console_roles cr on cr.id = ur.console_role_id
       where ur.role = 'admin' and p.status = 'active'
         and (ur.console_role_id is null
              or (cr.archived_at is null and 'reports.view' = any(cr.permissions)))
       order by name, p.id`;
  }

  async areaName(zoneId: string): Promise<string | null> {
    const rows = await this.prisma.$queryRaw<{ name: string }[]>`
      select name from public.zones where id = ${zoneId}::uuid`;
    return rows[0]?.name ?? null;
  }
}

/** Orders that never became a sale: never paid, or called off before the store made them. */
const NOT_SALES = Prisma.sql`('awaiting_payment', 'rejected', 'cancelled')`;

/** Gross as the overview counts it: what was charged before tips and discounts. */
const GROSS = Prisma.sql`(o.subtotal_centavos + o.delivery_fee_centavos + o.service_fee_centavos
  + o.small_order_fee_centavos)`;

/** KlikGo's share of a delivered order, from the settlement in the ledger (as on Sales). */
const COMMISSION = Prisma.sql`case when o.status = 'delivered' then
  coalesce((select sum(l.credit_centavos - l.debit_centavos) from public.ledger_entries l
             where l.order_id = o.id and l.account = 'platform_revenue'), 0)
  - (o.delivery_fee_centavos + o.service_fee_centavos + o.small_order_fee_centavos)
  + coalesce(o.rider_earnings_centavos, 0) else 0 end`;

const PLACED = Prisma.sql`coalesce(o.placed_at, o.created_at)`;

const zoneIs = (column: Prisma.Sql, zoneId: string | null): Prisma.Sql =>
  zoneId === null ? Prisma.sql`true` : Prisma.sql`${column} = ${zoneId}::uuid`;

const personName = (alias: string): Prisma.Sql =>
  Prisma.raw(`coalesce(nullif(btrim(${alias}.full_name), ''), ${alias}.email, 'Unnamed')`);

type Raw = Record<string, string | number | bigint | Prisma.Decimal | Date | null>;

/** Turns query columns into report cells: counts and sums as numbers, text as text. */
function cells(row: Raw): ReportRow {
  const out: Record<string, string | number | null> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === null || typeof value === "string") out[key] = value;
    else if (value instanceof Date) out[key] = day(value);
    else out[key] = num(value);
  }
  return out;
}

/**
 * The six reports' rows. Every figure uses the same definitions as the console screens: sales
 * skip orders that never became one, commission is known once an order is delivered, refunds
 * count unless they failed, and days are Manila days.
 */
export class PrismaReportData implements IReportData {
  constructor(private readonly prisma: PrismaClient) {}

  async rows(kind: ReportKind, query: ReportQuery): Promise<ReportRow[]> {
    const rows = await this.prisma.$queryRaw<Raw[]>(this.sql(kind, query));
    return rows.map(cells);
  }

  private sql(kind: ReportKind, q: ReportQuery): Prisma.Sql {
    switch (kind) {
      case "sales_summary":
        return this.sales(q);
      case "rider_performance":
        return this.riders(q);
      case "merchant_performance":
        return this.merchants(q);
      case "promo_performance":
        return this.promos(q);
      case "area_demand":
        return this.areas(q);
      case "payout_statement":
        return this.payouts(q);
    }
  }

  private sales(q: ReportQuery): Prisma.Sql {
    return Prisma.sql`
      with days as (
        select d::date as day
          from generate_series(${q.period.from}::date, ${q.period.to}::date, interval '1 day') d
      ), sales as (
        select timezone('Asia/Manila', ${PLACED})::date as day, count(*) as orders,
               sum(${GROSS}) as gross, sum(o.delivery_fee_centavos) as delivery_fees,
               sum(o.discount_centavos) as discounts, sum(${COMMISSION}) as commission
          from public.orders o
         where ${PLACED} >= ${q.start} and ${PLACED} < ${q.end}
           and o.status::text not in ${NOT_SALES}
           and ${zoneIs(Prisma.sql`o.zone_id`, q.zoneId)}
         group by 1
      ), refunds as (
        select timezone('Asia/Manila', rf.created_at)::date as day, sum(rf.amount_centavos) as refunds
          from public.refunds rf
          join public.orders o on o.id = rf.order_id
         where rf.created_at >= ${q.start} and rf.created_at < ${q.end}
           and rf.status::text <> 'failed'
           and ${zoneIs(Prisma.sql`o.zone_id`, q.zoneId)}
         group by 1
      )
      select to_char(d.day, 'YYYY-MM-DD') as "day",
             coalesce(s.orders, 0) as "orders", coalesce(s.gross, 0) as "gross",
             coalesce(s.delivery_fees, 0) as "deliveryFees",
             coalesce(s.discounts, 0) as "discounts",
             coalesce(s.commission, 0) as "commission", coalesce(r.refunds, 0) as "refunds",
             case when coalesce(s.gross, 0) > 0
                  then round(s.commission::numeric * 100 / s.gross, 1) end as "takeRate"
        from days d
        left join sales s on s.day = d.day
        left join refunds r on r.day = d.day
       order by d.day`;
  }

  private riders(q: ReportQuery): Prisma.Sql {
    return Prisma.sql`
      with delivered as (
        select o.id, o.rider_id, o.rider_earnings_centavos,
               (o.picked_up_at is not null and o.delivered_at - o.picked_up_at
                  > make_interval(mins => ${q.rideMinutes})) as late
          from public.orders o
         where o.status = 'delivered' and o.rider_id is not null
           and o.delivered_at >= ${q.start} and o.delivered_at < ${q.end}
           and ${zoneIs(Prisma.sql`o.zone_id`, q.zoneId)}
      )
      select ${personName("p")} as "rider", z.name as "area",
             count(*) as "deliveries",
             round(100.0 * count(*) filter (where not d.late) / count(*), 1) as "onTime",
             count(*) filter (where d.late) as "late",
             (select round(avg(rt.score)::numeric, 2) from public.ratings rt
               where rt.target_type = 'rider' and rt.target_id = r.id
                 and rt.order_id in (select id from delivered where rider_id = r.id)) as "rating",
             (select count(*) from public.ratings rt
               where rt.target_type = 'rider' and rt.target_id = r.id
                 and rt.order_id in (select id from delivered where rider_id = r.id)) as "ratings",
             coalesce(sum(d.rider_earnings_centavos), 0) as "earnings"
        from delivered d
        join public.riders r on r.id = d.rider_id
        join public.profiles p on p.id = r.user_id
        join public.zones z on z.id = r.zone_id
       group by r.id, p.full_name, p.email, z.name
       order by count(*) desc, 1`;
  }

  private merchants(q: ReportQuery): Prisma.Sql {
    return Prisma.sql`
      with placed as (
        select o.* from public.orders o
         where o.merchant_id is not null and o.status <> 'awaiting_payment'
           and ${PLACED} >= ${q.start} and ${PLACED} < ${q.end}
           and ${zoneIs(Prisma.sql`o.zone_id`, q.zoneId)}
      )
      select m.name as "store", z.name as "area",
             count(*) filter (where o.status::text not in ${NOT_SALES}) as "orders",
             coalesce(sum(${GROSS}) filter (where o.status::text not in ${NOT_SALES}), 0) as "gross",
             round((avg(extract(epoch from (o.ready_at - o.accepted_at)))
               filter (where o.ready_at is not null and o.accepted_at is not null) / 60)::numeric, 1)
               as "prepMinutes",
             count(*) filter (where o.status = 'rejected') as "rejected",
             count(*) filter (where o.status = 'cancelled'
                                and o.cancel_reason is distinct from 'merchant_timeout') as "cancelled",
             count(*) filter (where o.cancel_reason = 'merchant_timeout') as "missed",
             (select round(avg(rt.score)::numeric, 2) from public.ratings rt
               where rt.target_type = 'merchant' and rt.target_id = m.id
                 and rt.order_id in (select id from placed where merchant_id = m.id)) as "rating"
        from placed o
        join public.merchants m on m.id = o.merchant_id
        join public.zones z on z.id = m.zone_id
       group by m.id, m.name, z.name
       order by 3 desc, m.name`;
  }

  private promos(q: ReportQuery): Prisma.Sql {
    return Prisma.sql`
      select pr.code as "code", coalesce(z.name, 'All areas') as "area",
             count(*) as "redemptions", sum(rd.discount_centavos) as "discount",
             sum(${GROSS}) as "orderValue", round(avg(${GROSS})) as "averageOrder"
        from public.promo_redemptions rd
        join public.promos pr on pr.id = rd.promo_id
        join public.orders o on o.id = rd.order_id
        left join public.zones z on z.id = pr.zone_id
       where ${PLACED} >= ${q.start} and ${PLACED} < ${q.end}
         and o.status::text not in ${NOT_SALES}
         and ${zoneIs(Prisma.sql`o.zone_id`, q.zoneId)}
       group by pr.id, pr.code, z.name
       order by count(*) desc, pr.code`;
  }

  private areas(q: ReportQuery): Prisma.Sql {
    return Prisma.sql`
      select z.name as "area",
             count(o.id) as "orders",
             count(o.id) filter (where o.status = 'delivered') as "delivered",
             count(o.id) filter (where o.status in ('cancelled', 'rejected')) as "cancelled",
             count(distinct o.rider_id) filter (where o.status = 'delivered') as "riders",
             case when count(distinct o.rider_id) filter (where o.status = 'delivered') > 0
                  then round(count(o.id) filter (where o.status = 'delivered')::numeric
                    / count(distinct o.rider_id) filter (where o.status = 'delivered'), 1) end
               as "ordersPerRider",
             round((avg(extract(epoch from (o.delivered_at - ${PLACED})))
               filter (where o.status = 'delivered') / 60)::numeric, 1) as "deliveryMinutes"
        from public.zones z
        left join public.orders o on o.zone_id = z.id and o.status <> 'awaiting_payment'
             and ${PLACED} >= ${q.start} and ${PLACED} < ${q.end}
       where ${zoneIs(Prisma.sql`z.id`, q.zoneId)}
       group by z.id, z.name
       order by count(o.id) desc, z.name`;
  }

  private payouts(q: ReportQuery): Prisma.Sql {
    return Prisma.sql`
      select coalesce(m.name, ${personName("rp")}) as "payee",
             case when p.party_type = 'merchant' then 'Store' else 'Rider' end as "type",
             to_char(p.period_start, 'YYYY-MM-DD') || ' to ' || to_char(p.period_end, 'YYYY-MM-DD')
               as "week",
             initcap(replace(p.status::text, '_', ' ')) as "status",
             p.earnings_centavos as "earnings", p.cash_netted_centavos as "cashNetted",
             p.amount_centavos as "amount", p.reference as "reference",
             to_char(timezone('Asia/Manila', p.paid_at), 'YYYY-MM-DD') as "paidOn"
        from public.payouts p
        left join public.merchants m on p.party_type = 'merchant' and m.id = p.party_id
        left join public.riders r on p.party_type = 'rider' and r.id = p.party_id
        left join public.profiles rp on rp.id = r.user_id
       where p.period_start between ${q.period.from}::date and ${q.period.to}::date
         and ${zoneIs(Prisma.sql`coalesce(m.zone_id, r.zone_id)`, q.zoneId)}
       order by p.period_start, 2 desc, 1`;
  }
}
