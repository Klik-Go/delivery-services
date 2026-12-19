import type {
  BetaTesterRecord,
  IBetaListSwitch,
  IBetaTesterRepository,
  NewBetaTester,
  UnlistedCustomer,
} from "@klikgo/core";
import { BETA_LIST_FLAG } from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";

// A race between two admins adding the same number hits the partial unique index
// (beta_testers_active_phone_idx). Prisma reports it as P2002, or as P2010 with 23505.
const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  (error.code === "P2002" || (error.code === "P2010" && /23505/.test(error.message)));

const TESTER_SELECT = {
  id: true,
  phone: true,
  note: true,
  added_at: true,
  profiles_beta_testers_added_byToprofiles: { select: { full_name: true } },
} as const;

type TesterRow = Prisma.beta_testersGetPayload<{ select: typeof TESTER_SELECT }>;

/**
 * The beta list (Phase 14.11). Removing marks the row removed so the history stays; the
 * customer's account is never touched. Which numbers have an account comes from profiles.phone.
 */
export class PrismaBetaTesterRepository implements IBetaTesterRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listed(): Promise<BetaTesterRecord[]> {
    const rows = await this.prisma.beta_testers.findMany({
      where: { removed_at: null },
      orderBy: { added_at: "desc" },
      select: TESTER_SELECT,
    });
    return this.withAccounts(rows);
  }

  async unlistedCustomers(limit: number): Promise<UnlistedCustomer[]> {
    const listed = await this.prisma.beta_testers.findMany({
      where: { removed_at: null },
      select: { phone: true },
    });
    const rows = await this.prisma.profiles.findMany({
      where: {
        phone: { not: null, notIn: listed.map((row) => row.phone) },
        status: "active",
        // Customers only: riders and staff cannot use the test code anyway.
        user_roles_user_roles_user_idToprofiles: {
          some: { role: "customer" },
          none: { role: { not: "customer" } },
        },
      },
      orderBy: { created_at: "desc" },
      take: limit,
      select: { id: true, phone: true, full_name: true, created_at: true },
    });
    return rows.flatMap((row) =>
      row.phone
        ? [{ userId: row.id, phone: row.phone, name: row.full_name, joinedAt: row.created_at }]
        : [],
    );
  }

  async isListed(phone: string): Promise<boolean> {
    const count = await this.prisma.beta_testers.count({ where: { phone, removed_at: null } });
    return count > 0;
  }

  async add(input: NewBetaTester): Promise<BetaTesterRecord | null> {
    if (await this.isListed(input.phone)) return null;
    try {
      const row = await this.prisma.beta_testers.create({
        data: { phone: input.phone, note: input.note, added_by: input.addedBy },
        select: TESTER_SELECT,
      });
      const [record] = await this.withAccounts([row]);
      return record ?? null;
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  async remove(
    id: string,
    removedBy: string,
    at: Date,
  ): Promise<{ readonly phone: string } | null> {
    const row = await this.prisma.beta_testers.findFirst({
      where: { id, removed_at: null },
      select: { phone: true },
    });
    if (!row) return null;
    const updated = await this.prisma.beta_testers.updateMany({
      where: { id, removed_at: null },
      data: { removed_at: at, removed_by: removedBy },
    });
    return updated.count === 1 ? { phone: row.phone } : null;
  }

  private async withAccounts(rows: readonly TesterRow[]): Promise<BetaTesterRecord[]> {
    const accounts = await this.prisma.profiles.findMany({
      where: { phone: { in: rows.map((row) => row.phone) } },
      select: { phone: true, full_name: true },
    });
    return rows.map((row) => {
      const account = accounts.find((candidate) => candidate.phone === row.phone);
      return {
        id: row.id,
        phone: row.phone,
        note: row.note,
        addedAt: row.added_at,
        addedByName: row.profiles_beta_testers_added_byToprofiles?.full_name ?? null,
        hasAccount: account !== undefined,
        customerName: account?.full_name ?? null,
      };
    });
  }
}

/** The "beta list only" switch from feature_flags, cached briefly like the other switches. */
export class PrismaBetaListSwitch implements IBetaListSwitch {
  private cache: { at: number; on: boolean } | null = null;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly ttlMs = 10_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Drops the cache (an admin changed the switch on this server). */
  forget(): void {
    this.cache = null;
  }

  async isOn(): Promise<boolean> {
    if (this.cache && this.now() - this.cache.at <= this.ttlMs) return this.cache.on;
    const row = await this.prisma.feature_flags.findUnique({
      where: { key: BETA_LIST_FLAG },
      select: { enabled: true },
    });
    // A missing row means the switch was never added: every number may use the test code.
    const on = row?.enabled ?? false;
    this.cache = { at: this.now(), on };
    return on;
  }
}
