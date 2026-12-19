import {
  logLevel,
  type ConsoleLogFilter,
  type ConsoleLogRow,
  type ConsoleLogStats,
  type IConsoleLogsQuery,
  type LogActionSets,
  type PageWindow,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { AppRole, ConsoleLogTab } from "@klikgo/types";
import { num, searchFilter } from "./console-sql";

/** The record's name or code, for the entity types people recognise by name. */
const ENTITY_LABEL = Prisma.sql`
  case a.entity_type
    when 'orders' then (select o.code from public.orders o where o.id = a.entity_id)
    when 'merchants' then (select m.name from public.merchants m where m.id = a.entity_id)
    when 'zones' then (select z.name from public.zones z where z.id = a.entity_id)
    when 'promos' then (select pr.code from public.promos pr where pr.id = a.entity_id)
    when 'product_tags' then (select t.name from public.product_tags t where t.id = a.entity_id)
    when 'console_roles' then (select cr.name from public.console_roles cr where cr.id = a.entity_id)
    when 'report_schedules' then (select rs.name from public.report_schedules rs where rs.id = a.entity_id)
    when 'report_runs' then (select coalesce(rs.name, rr.kind::text) from public.report_runs rr left join public.report_schedules rs on rs.id = rr.schedule_id where rr.id = a.entity_id)
    when 'profiles' then (select coalesce(e.full_name, e.email) from public.profiles e where e.id = a.entity_id)
    when 'riders' then (select coalesce(e.full_name, e.email) from public.profiles e where e.id = a.entity_id)
    else null
  end`;

const inList = (values: readonly string[]): Prisma.Sql =>
  values.length === 0 ? Prisma.sql`false` : Prisma.sql`a.action = any(${[...values]}::text[])`;

function tabFilter(tab: ConsoleLogTab, sets: LogActionSets): Prisma.Sql {
  switch (tab) {
    case "all":
      return Prisma.sql`true`;
    case "changes":
      return Prisma.sql`not (${inList(sets.signIns)}) and not (${inList(sets.reads)})`;
    case "sign_ins":
      return inList(sets.signIns);
    case "warnings":
      return inList(sets.warnings);
    case "critical":
      return inList(sets.critical);
  }
}

function where(filter: Omit<ConsoleLogFilter, "tab">): Prisma.Sql {
  const actor =
    filter.actor === undefined
      ? Prisma.sql`true`
      : filter.actor === "system"
        ? Prisma.sql`a.actor_id is null`
        : Prisma.sql`a.actor_id = ${filter.actor}::uuid`;
  const search = searchFilter(filter.q, [
    Prisma.sql`a.action`,
    Prisma.sql`(${ENTITY_LABEL})`,
    Prisma.sql`p.full_name`,
  ]);
  return Prisma.sql`a.created_at >= ${filter.from} and a.created_at < ${filter.to}
    and ${actor} and ${search}`;
}

type MetaValue = string | number | boolean | null;

/** Flat, displayable meta: nested values become JSON text. */
function flatMeta(meta: Prisma.JsonValue): Record<string, MetaValue> {
  if (meta === null || typeof meta !== "object" || Array.isArray(meta)) return {};
  const out: Record<string, MetaValue> = {};
  for (const [key, value] of Object.entries(meta)) {
    out[key] =
      value === null ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
        ? value
        : JSON.stringify(value);
  }
  return out;
}

interface LogRow {
  id: bigint;
  created_at: Date;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: AppRole | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_label: string | null;
  ip: string | null;
  meta: Prisma.JsonValue;
}

/** The audit log for the Activity logs screen (read-only; the table is append-only). */
export class PrismaConsoleLogs implements IConsoleLogsQuery {
  constructor(private readonly prisma: PrismaClient) {}

  async rows(
    filter: ConsoleLogFilter,
    sets: LogActionSets,
    window: PageWindow,
  ): Promise<ConsoleLogRow[]> {
    const rows = await this.prisma.$queryRaw<LogRow[]>`
      select a.id, a.created_at, a.actor_id, coalesce(p.full_name, p.email) as actor_name,
             a.actor_role::text as actor_role, a.action, a.entity_type, a.entity_id,
             ${ENTITY_LABEL} as entity_label, host(a.ip) as ip, a.meta
        from public.audit_logs a
        left join public.profiles p on p.id = a.actor_id
       where ${where(filter)} and ${tabFilter(filter.tab, sets)}
       order by a.created_at desc, a.id desc
       limit ${window.limit} offset ${window.offset}`;
    return rows.map((row) => ({
      id: row.id.toString(),
      at: row.created_at,
      actorId: row.actor_id,
      actorName: row.actor_name,
      actorRole: row.actor_role,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      entityLabel: row.entity_label,
      ip: row.ip,
      level: logLevel(row.action),
      meta: flatMeta(row.meta),
    }));
  }

  async counts(
    filter: Omit<ConsoleLogFilter, "tab">,
    sets: LogActionSets,
  ): Promise<Record<ConsoleLogTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<ConsoleLogTab, bigint>[]>`
      select count(*) as all,
             count(*) filter (where ${tabFilter("changes", sets)}) as changes,
             count(*) filter (where ${tabFilter("sign_ins", sets)}) as sign_ins,
             count(*) filter (where ${tabFilter("warnings", sets)}) as warnings,
             count(*) filter (where ${tabFilter("critical", sets)}) as critical
        from public.audit_logs a
        left join public.profiles p on p.id = a.actor_id
       where ${where(filter)}`;
    return {
      all: num(row?.all),
      changes: num(row?.changes),
      sign_ins: num(row?.sign_ins),
      warnings: num(row?.warnings),
      critical: num(row?.critical),
    };
  }

  async stats(since: Date, sets: LogActionSets): Promise<ConsoleLogStats> {
    const [row] = await this.prisma.$queryRaw<
      {
        events: bigint;
        people: bigint;
        system_events: bigint;
        changes: bigint;
        warnings: bigint;
        critical: bigint;
      }[]
    >`
      select count(*) as events,
             count(distinct a.actor_id) as people,
             count(*) filter (where a.actor_id is null and not (${inList(sets.signIns)})) as system_events,
             count(*) filter (where ${tabFilter("changes", sets)}) as changes,
             count(*) filter (where ${tabFilter("warnings", sets)}) as warnings,
             count(*) filter (where ${tabFilter("critical", sets)}) as critical
        from public.audit_logs a
       where a.created_at >= ${since}`;
    return {
      events: num(row?.events),
      people: num(row?.people),
      systemEvents: num(row?.system_events),
      changes: num(row?.changes),
      warnings: num(row?.warnings),
      critical: num(row?.critical),
    };
  }

  async actors(since: Date): Promise<{ id: string; name: string }[]> {
    return this.prisma.$queryRaw<{ id: string; name: string }[]>`
      select p.id, coalesce(p.full_name, p.email, 'Unnamed') as name
        from public.profiles p
       where p.id in (select distinct a.actor_id from public.audit_logs a
                       where a.created_at >= ${since} and a.actor_id is not null)
       order by 2, 1
       limit 200`;
  }
}
