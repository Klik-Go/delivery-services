import type {
  BetaTesterRecord,
  IBetaListSwitch,
  IBetaTesterRepository,
  NewBetaTester,
  UnlistedCustomer,
} from "../beta/ports";

/** A customer account the fake knows, to fill hasAccount, customerName and the unlisted list. */
export interface BetaCustomer {
  readonly userId: string;
  readonly phone: string;
  readonly name: string | null;
  readonly joinedAt: Date;
}

interface Row extends NewBetaTester {
  readonly id: string;
  readonly addedAt: Date;
  removedAt: Date | null;
  removedBy: string | null;
}

/** The beta list in memory, with the same rules as the Prisma repository. */
export class InMemoryBetaTesters implements IBetaTesterRepository {
  readonly rows: Row[] = [];
  readonly customers: BetaCustomer[] = [];
  /** Admin names by id, for addedByName. */
  readonly names = new Map<string, string>();
  private seq = 0;

  constructor(private readonly now: () => Date = () => new Date()) {}

  listed(): Promise<BetaTesterRecord[]> {
    return Promise.resolve(
      this.rows
        .filter((row) => row.removedAt === null)
        .sort((a, b) => b.addedAt.getTime() - a.addedAt.getTime())
        .map((row) => this.view(row)),
    );
  }

  unlistedCustomers(limit: number): Promise<UnlistedCustomer[]> {
    const listed = new Set(this.rows.filter((r) => r.removedAt === null).map((r) => r.phone));
    return Promise.resolve(
      this.customers
        .filter((customer) => !listed.has(customer.phone))
        .sort((a, b) => b.joinedAt.getTime() - a.joinedAt.getTime())
        .slice(0, limit)
        .map((customer) => ({ ...customer })),
    );
  }

  isListed(phone: string): Promise<boolean> {
    return Promise.resolve(this.rows.some((row) => row.phone === phone && row.removedAt === null));
  }

  add(input: NewBetaTester): Promise<BetaTesterRecord | null> {
    if (this.rows.some((row) => row.phone === input.phone && row.removedAt === null))
      return Promise.resolve(null);
    this.seq += 1;
    const row: Row = {
      ...input,
      // A real uuid shape, so route tests can pass it through id validation.
      id: `00000000-0000-4000-9000-${String(this.seq).padStart(12, "0")}`,
      addedAt: new Date(this.now().getTime() + this.seq),
      removedAt: null,
      removedBy: null,
    };
    this.rows.push(row);
    return Promise.resolve(this.view(row));
  }

  remove(id: string, removedBy: string, at: Date): Promise<{ readonly phone: string } | null> {
    const row = this.rows.find((candidate) => candidate.id === id && candidate.removedAt === null);
    if (!row) return Promise.resolve(null);
    row.removedAt = at;
    row.removedBy = removedBy;
    return Promise.resolve({ phone: row.phone });
  }

  private view(row: Row): BetaTesterRecord {
    const customer = this.customers.find((candidate) => candidate.phone === row.phone);
    return {
      id: row.id,
      phone: row.phone,
      note: row.note,
      addedAt: row.addedAt,
      addedByName: this.names.get(row.addedBy) ?? null,
      hasAccount: customer !== undefined,
      customerName: customer?.name ?? null,
    };
  }
}

/** The "beta list only" switch, set directly by tests. */
export class FakeBetaListSwitch implements IBetaListSwitch {
  on = false;

  isOn(): Promise<boolean> {
    return Promise.resolve(this.on);
  }
}
