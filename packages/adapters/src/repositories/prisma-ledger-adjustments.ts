import type {
  AdjustmentParty,
  AdjustmentPartyOption,
  ILedgerAdjustmentRepository,
  NewAdjustment,
  StoredAdjustment,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import { containsPattern } from "./prisma-console-search";
import { post } from "./prisma-finance-repository";

const PARTY_LIMIT = 8;

/** Postgres unique_violation: another reversal of the same adjustment won the race. */
function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2002" || (error.code === "P2010" && /23505/.test(error.message)))
  );
}

/** ledger_adjustments and their ledger rows, written together in one transaction. */
export class PrismaLedgerAdjustments implements ILedgerAdjustmentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async party(type: AdjustmentParty, id: string): Promise<AdjustmentPartyOption | null> {
    const [row] = await this.query(type, Prisma.sql`x.id = ${id}::uuid`);
    return row ?? null;
  }

  parties(type: AdjustmentParty, term: string): Promise<AdjustmentPartyOption[]> {
    return this.query(type, Prisma.sql`x.name ilike ${containsPattern(term)}`);
  }

  private async query(type: AdjustmentParty, where: Prisma.Sql): Promise<AdjustmentPartyOption[]> {
    const source =
      type === "merchant"
        ? Prisma.sql`select m.id, m.name, z.name as detail from public.merchants m
                       join public.zones z on z.id = m.zone_id`
        : Prisma.sql`select r.id, coalesce(p.full_name, 'Rider') as name, z.name as detail
                       from public.riders r
                       join public.profiles p on p.id = r.user_id
                       join public.zones z on z.id = r.zone_id`;
    return this.prisma.$queryRaw<AdjustmentPartyOption[]>`
      select x.id, x.name, x.detail from (${source}) x
       where ${where} order by x.name limit ${PARTY_LIMIT}`;
  }

  async orderIdByCode(code: string): Promise<string | null> {
    const order = await this.prisma.orders.findFirst({ where: { code }, select: { id: true } });
    return order?.id ?? null;
  }

  async adjustment(id: string): Promise<StoredAdjustment | null> {
    const [row] = await this.prisma.$queryRaw<
      {
        id: string;
        number: number;
        party_type: AdjustmentParty;
        party_id: string;
        order_id: string | null;
        amount_centavos: number;
        reverses_id: string | null;
        reversed_by_id: string | null;
      }[]
    >`
      select a.id, a.number, a.party_type::text as party_type, a.party_id, a.order_id,
             a.amount_centavos, a.reverses_id,
             (select r.id from public.ledger_adjustments r where r.reverses_id = a.id)
               as reversed_by_id
        from public.ledger_adjustments a
       where a.id = ${id}::uuid`;
    if (!row) return null;
    return {
      id: row.id,
      reference: `ADJ-${String(row.number)}`,
      partyType: row.party_type,
      partyId: row.party_id,
      orderId: row.order_id,
      amountCentavos: row.amount_centavos,
      reversesId: row.reverses_id,
      reversedById: row.reversed_by_id,
    };
  }

  async record(input: NewAdjustment): Promise<{ id: string; reference: string } | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const txnId = await post(tx, input.ledger);
        const [saved] = await tx.$queryRaw<{ id: string; number: number }[]>`
          insert into public.ledger_adjustments
            (party_type, party_id, order_id, amount_centavos, reason, txn_id, reverses_id, created_by)
          values (${input.partyType}::public.ledger_party, ${input.partyId}::uuid,
                  ${input.orderId}::uuid, ${input.amountCentavos}, ${input.reason},
                  ${txnId}::uuid, ${input.reversesId}::uuid, ${input.createdBy}::uuid)
          returning id, number`;
        if (!saved) throw new Error("ledger_adjustments insert returned nothing");
        return { id: saved.id, reference: `ADJ-${String(saved.number)}` };
      });
    } catch (error) {
      if (input.reversesId && isUniqueViolation(error)) return null;
      throw error;
    }
  }
}
