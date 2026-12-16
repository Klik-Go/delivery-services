import type {
  ConsolePayoutFilter,
  ConsolePayoutRow,
  ConsolePayoutStats,
  IConsolePayoutsQuery,
  PageWindow,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { ConsolePayoutTab } from "@klikgo/types";
import { num, searchFilter, shortCode } from "./console-sql";
import { partyName, toPayout, type PayoutRow } from "./prisma-finance-repository";

const TAB_STATUS: Record<Exclude<ConsolePayoutTab, "all">, string> = {
  scheduled: "draft",
  processing: "approved",
  paid: "paid",
  on_hold: "failed",
};

function tabFilter(tab: ConsolePayoutTab): Prisma.Sql {
  return tab === "all" ? Prisma.sql`true` : Prisma.sql`p.status::text = ${TAB_STATUS[tab]}`;
}

/**
 * Payouts across every week for the console's Payouts screen. A payout keeps the account it was
 * sent to; drafts fall back to the payee's current account, as the transfer CSV does.
 */
export class PrismaConsolePayouts implements IConsolePayoutsQuery {
  constructor(private readonly prisma: PrismaClient) {}

  private readonly from = Prisma.sql`
    from public.payouts p
    left join public.payout_accounts a on a.party_type = p.party_type and a.party_id = p.party_id`;

  private where(filter: Omit<ConsolePayoutFilter, "tab">): Prisma.Sql {
    const party =
      filter.party === undefined
        ? Prisma.sql`true`
        : Prisma.sql`p.party_type::text = ${filter.party}`;
    const method =
      filter.method === undefined
        ? Prisma.sql`true`
        : Prisma.sql`coalesce(p.method, a.method) = ${filter.method}`;
    return Prisma.sql`${party} and ${method} and ${searchFilter(filter.q, [
      partyName,
      Prisma.sql`('PO-' || upper(left(p.id::text, 8)))`,
      Prisma.sql`p.reference`,
    ])}`;
  }

  async rows(filter: ConsolePayoutFilter, window: PageWindow): Promise<ConsolePayoutRow[]> {
    const rows = await this.prisma.$queryRaw<PayoutRow[]>`
      select p.id, p.party_type::text as party_type, p.party_id, ${partyName} as party_name,
             p.period_start, p.period_end, p.earnings_centavos, p.cash_netted_centavos,
             p.amount_centavos, p.status::text as status, p.reference, p.paid_at, p.failure_reason,
             coalesce(p.method, a.method) as method,
             coalesce(p.account_name, a.account_name) as account_name,
             coalesce(p.account_number, a.account_number) as account_number,
             coalesce(p.bank_name, a.bank_name) as bank_name
        ${this.from}
       where ${this.where(filter)} and ${tabFilter(filter.tab)}
       order by p.period_start desc, (p.status = 'failed') desc, party_name, p.id
       limit ${window.limit} offset ${window.offset}`;
    return rows.map((row) => ({ ...toPayout(row), code: shortCode("PO", row.id) }));
  }

  async counts(
    filter: Omit<ConsolePayoutFilter, "tab">,
  ): Promise<Record<ConsolePayoutTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<ConsolePayoutTab, bigint>[]>`
      select count(*) as all,
             count(*) filter (where ${tabFilter("scheduled")}) as scheduled,
             count(*) filter (where ${tabFilter("processing")}) as processing,
             count(*) filter (where ${tabFilter("paid")}) as paid,
             count(*) filter (where ${tabFilter("on_hold")}) as on_hold
        ${this.from}
       where ${this.where(filter)}`;
    return {
      all: num(row?.all),
      scheduled: num(row?.scheduled),
      processing: num(row?.processing),
      paid: num(row?.paid),
      on_hold: num(row?.on_hold),
    };
  }

  async stats(todayStart: Date): Promise<Omit<ConsolePayoutStats, "nextWeek">> {
    const [row] = await this.prisma.$queryRaw<
      {
        due: bigint | null;
        due_payees: bigint;
        released: bigint | null;
        released_count: bigint;
        on_hold: bigint;
      }[]
    >`
      select sum(p.amount_centavos) filter (where p.status in ('draft', 'approved')) as due,
             count(distinct (p.party_type, p.party_id))
               filter (where p.status in ('draft', 'approved')) as due_payees,
             sum(p.amount_centavos) filter (where p.paid_at >= ${todayStart}) as released,
             count(*) filter (where p.paid_at >= ${todayStart}) as released_count,
             count(*) filter (where p.status = 'failed'
                                and p.period_start = (select max(period_start) from public.payouts))
               as on_hold
        from public.payouts p`;
    return {
      dueCentavos: num(row?.due),
      duePayees: num(row?.due_payees),
      releasedTodayCentavos: num(row?.released),
      releasedToday: num(row?.released_count),
      onHold: num(row?.on_hold),
    };
  }
}
