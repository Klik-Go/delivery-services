import type { CsvFile } from "../finance/payout-service";
import { merchantsCsv } from "./exports";
import {
  CONSOLE_MERCHANT_TABS,
  type ConsoleMerchantTab,
  type ConsoleMerchantsQuery,
  type MerchantApplicationInput,
  type MerchantCategory,
  type MerchantProfileUpdateInput,
} from "@klikgo/types";
import { normalizePhilippineMobile } from "../auth/phone";
import type { SessionUser } from "../auth/session-user";
import type {
  ApplicationReceipt,
  MerchantOnboardingService,
} from "../merchant/merchant-onboarding-service";
import type { IBusinessSettings } from "../ops/business-settings";
import type { ConsoleAccess } from "../ops/console-access";
import type { ZoneScope } from "../ops/ports";
import type { Clock } from "../ports/clock";
import { ConflictError, NotFoundError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import {
  auditedExport,
  EXPORT_LIMIT,
  narrowScope,
  pageWindow,
  zeroCounts,
  type PageWindow,
  type RecordPage,
} from "./records";

const DAY_MS = 86_400_000;

/**
 * A row of the Merchants list: a live store, or a partner application still waiting for review
 * (applications have no store yet, so commission, rating and orders are empty).
 */
export interface ConsoleMerchantRow {
  readonly kind: "store" | "application";
  readonly id: string;
  readonly name: string;
  /** The store page (`/s/<slug>`); applications have none yet. */
  readonly slug: string | null;
  readonly category: MerchantCategory;
  readonly ownerName: string | null;
  readonly phone: string | null;
  /** Applications only: where the review team writes back. */
  readonly email: string | null;
  readonly address: string | null;
  readonly zoneId: string | null;
  readonly zoneName: string | null;
  readonly status: "active" | "suspended" | "pending";
  readonly isOpen: boolean;
  readonly commissionBps: number | null;
  readonly ratingAvg: number | null;
  readonly ratingCount: number;
  readonly orders30d: number;
  /** Orders the store let time out (no confirmation) in the strike window; 0 for applications. */
  readonly strikes: number;
  readonly createdAt: Date;
}

export interface ConsoleMerchantStats {
  readonly active: number;
  /** Stores that went live in the last 30 days. */
  readonly newThisMonth: number;
  readonly pendingApplications: number;
  readonly oldestApplicationAt: Date | null;
  readonly avgCommissionBps: number | null;
  readonly minCommissionBps: number | null;
  readonly maxCommissionBps: number | null;
  /** Accepted → ready, average over the last 7 days and the 7 before. */
  readonly avgPrepMinutes: number | null;
  readonly avgPrepMinutesBefore: number | null;
}

export interface ConsoleMerchantFilter {
  readonly scope: ZoneScope;
  readonly tab: ConsoleMerchantTab;
  readonly q: string | undefined;
  readonly category: MerchantCategory | undefined;
  readonly since: Date;
  /** Strikes count from here (now less the admin's strike window). */
  readonly strikesSince: Date;
}

export interface MerchantProfilePatch {
  readonly name?: string | undefined;
  readonly category?: MerchantCategory | undefined;
  readonly phone?: string | undefined;
  readonly addressLine?: string | undefined;
}

export interface IConsoleMerchantsQuery {
  rows(filter: ConsoleMerchantFilter, window: PageWindow): Promise<ConsoleMerchantRow[]>;
  counts(filter: Omit<ConsoleMerchantFilter, "tab">): Promise<Record<ConsoleMerchantTab, number>>;
  stats(scope: ZoneScope, now: Date): Promise<ConsoleMerchantStats>;
  storeZone(merchantId: string): Promise<string | null>;
  updateProfile(merchantId: string, patch: MerchantProfilePatch): Promise<boolean>;
}

/** The page's figures plus the strike rule from Settings, so the screen can flag stores. */
export type ConsoleMerchantStatsView = ConsoleMerchantStats & {
  readonly strikeAlertCount: number;
  readonly strikeWindowDays: number;
};

export type ConsoleMerchantsPage = RecordPage<
  ConsoleMerchantRow,
  ConsoleMerchantTab,
  ConsoleMerchantStatsView
>;

/**
 * The console's Merchants screen: live stores and waiting applications in one list, listing
 * edits by admins, and adding a store on a partner's behalf (it becomes an application, so the
 * usual review, commission and owner invite still happen). Status and commission changes stay
 * with MerchantAdminService; approval with MerchantOnboardingService.
 */
export class ConsoleMerchantsService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleMerchantsQuery;
      readonly onboarding: Pick<MerchantOnboardingService, "apply">;
      readonly settings: IBusinessSettings;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsoleMerchantsQuery,
  ): Promise<Result<ConsoleMerchantsPage, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const window = pageWindow(input.page);
    const scope = narrowScope(allowed.value.scope, input.zoneId);
    const now = this.deps.clock.now();
    const { strikeAlertCount, strikeWindowDays } = (await this.deps.settings.current()).stores;
    if (!scope) {
      return ok({
        rows: [],
        total: 0,
        page: input.page,
        pageSize: window.limit,
        counts: zeroCounts(CONSOLE_MERCHANT_TABS),
        stats: {
          active: 0,
          newThisMonth: 0,
          pendingApplications: 0,
          oldestApplicationAt: null,
          avgCommissionBps: null,
          minCommissionBps: null,
          maxCommissionBps: null,
          avgPrepMinutes: null,
          avgPrepMinutesBefore: null,
          strikeAlertCount,
          strikeWindowDays,
        },
      });
    }
    const filter = {
      scope,
      tab: input.tab,
      q: input.q,
      category: input.category,
      since: new Date(now.getTime() - 30 * DAY_MS),
      strikesSince: new Date(now.getTime() - strikeWindowDays * DAY_MS),
    };
    const [rows, counts, stats] = await Promise.all([
      this.deps.query.rows(filter, window),
      this.deps.query.counts(filter),
      this.deps.query.stats(scope, now),
    ]);
    return ok({
      rows,
      total: counts[input.tab],
      page: input.page,
      pageSize: window.limit,
      counts,
      stats: { ...stats, strikeAlertCount, strikeWindowDays },
    });
  }

  async exportRows(
    user: SessionUser | null,
    input: Omit<ConsoleMerchantsQuery, "page">,
  ): Promise<Result<ConsoleMerchantRow[], AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const scope = narrowScope(allowed.value.scope, input.zoneId);
    if (!scope) return ok([]);
    const now = this.deps.clock.now();
    const since = new Date(now.getTime() - 30 * DAY_MS);
    const { strikeWindowDays } = (await this.deps.settings.current()).stores;
    const strikesSince = new Date(now.getTime() - strikeWindowDays * DAY_MS);
    return ok(
      await this.deps.query.rows(
        { scope, tab: input.tab, q: input.q, category: input.category, since, strikesSince },
        { offset: 0, limit: EXPORT_LIMIT },
      ),
    );
  }

  /** Admins correct a store's listing (name, category, phone, address). */
  async update(
    user: SessionUser | null,
    merchantId: string,
    input: MerchantProfileUpdateInput,
  ): Promise<Result<{ readonly merchantId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    if (!(await this.deps.query.storeZone(merchantId))) {
      return err(new NotFoundError("Store", merchantId));
    }
    let phone: string | undefined;
    if (input.phone !== undefined) {
      const normalised = normalizePhilippineMobile(input.phone);
      if (!normalised.ok) return normalised;
      phone = normalised.value;
    }
    const saved = await this.deps.query.updateProfile(merchantId, {
      name: input.name,
      category: input.category,
      phone,
      addressLine: input.addressLine,
    });
    if (!saved) return err(new ConflictError("This store was just changed. Refresh to see it."));
    await this.deps.access.record(
      admin.value,
      "merchant.update",
      { type: "merchants", id: merchantId },
      {
        reason: input.reason,
        name: input.name ?? null,
        category: input.category ?? null,
        phoneChanged: phone !== undefined,
        addressChanged: input.addressLine !== undefined,
      },
    );
    return ok({ merchantId });
  }

  /** Records a partner application typed in by an admin (for partners who signed up offline). */
  async create(
    user: SessionUser | null,
    input: MerchantApplicationInput,
  ): Promise<Result<ApplicationReceipt, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const { website: _honeypot, ...fields } = input;
    const receipt = await this.deps.onboarding.apply(fields, {
      clientIp: `console:${admin.value.id}`,
    });
    if (!receipt.ok) return receipt;
    await this.deps.access.record(
      admin.value,
      "merchant.application_create",
      { type: "merchant_applications", id: receipt.value.applicationId },
      { inArea: receipt.value.inArea },
    );
    return receipt;
  }

  /** The current tab and filters as a CSV download (audited). */
  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsoleMerchantsQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    return auditedExport(
      this.deps.access,
      user,
      "merchants",
      input.tab,
      await this.exportRows(user, input),
      (rows) => merchantsCsv(rows, this.deps.clock.now()),
    );
  }
}
