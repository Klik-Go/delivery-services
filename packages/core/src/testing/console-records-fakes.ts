import {
  CONSOLE_MERCHANT_TABS,
  CONSOLE_ORDER_TABS,
  CONSOLE_PAYOUT_TABS,
  CONSOLE_RIDER_TABS,
  CONSOLE_SALES_TABS,
  type ConsoleMerchantTab,
  type ConsoleOrderTab,
  type ConsolePayoutTab,
  type ConsoleRiderTab,
  type ConsoleSalesTab,
} from "@klikgo/types";
import type {
  AdjustmentParty,
  AdjustmentPartyOption,
  ILedgerAdjustmentRepository,
  NewAdjustment,
  StoredAdjustment,
} from "../console/adjustments";
import type { IManualOrderLookup, ManualOrderCustomer } from "../console/manual-order";
import type {
  ConsoleMerchantFilter,
  ConsoleMerchantRow,
  ConsoleMerchantStats,
  IConsoleMerchantsQuery,
  MerchantProfilePatch,
} from "../console/merchants";
import type {
  ConsoleOrderFilter,
  ConsoleOrderRow,
  ConsoleOrderStats,
  IConsoleOrdersQuery,
} from "../console/orders";
import type {
  ConsolePayoutFilter,
  ConsolePayoutRow,
  ConsolePayoutStats,
  IConsolePayoutsQuery,
} from "../console/payouts";
import type { PageWindow } from "../console/records";
import type {
  ConsoleRiderFilter,
  ConsoleRiderRow,
  ConsoleRiderStats,
  IConsoleRidersQuery,
  RiderProfilePatch,
} from "../console/riders";
import type {
  ConsoleSalesFilter,
  ConsoleSalesRow,
  IConsoleSalesQuery,
  SalesBucket,
  SalesFigures,
} from "../console/sales";
import { EMPTY_SALES_FIGURES } from "../console/sales";
import type { ZoneScope } from "../ops/ports";

const page = <T>(rows: readonly T[], window: PageWindow): T[] =>
  rows.slice(window.offset, window.offset + window.limit);
const inScope = (scope: ZoneScope, zoneId: string | null): boolean =>
  scope === "all" || (zoneId !== null && scope.includes(zoneId));
const matches = (q: string | undefined, ...fields: (string | null)[]): boolean =>
  !q || fields.some((field) => field?.toLowerCase().includes(q.toLowerCase()));
function countBy<Tab extends string>(
  tabs: readonly Tab[],
  inTab: (tab: Tab) => number,
): Record<Tab, number> {
  return Object.fromEntries(tabs.map((tab) => [tab, inTab(tab)])) as Record<Tab, number>;
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

const LIVE = ["placed", "accepted", "preparing", "ready", "picked_up"];

export function orderInTab(row: ConsoleOrderRow, tab: ConsoleOrderTab, now: Date): boolean {
  switch (tab) {
    case "all":
      return true;
    case "live":
      return LIVE.includes(row.status);
    case "scheduled":
      return row.scheduledFor !== null && row.scheduledFor > now;
    case "delivered":
      return row.status === "delivered";
    case "cancelled":
      return ["cancelled", "rejected", "failed_delivery"].includes(row.status);
  }
}

export class FakeConsoleOrders implements IConsoleOrdersQuery {
  readonly orders: ConsoleOrderRow[] = [];
  statsValue: ConsoleOrderStats = {
    live: 0,
    placedLastHour: 0,
    avgDeliveryMinutes: null,
    unassigned: 0,
    longestUnassignedMinutes: null,
    cancelledToday: 0,
    ordersToday: 0,
    stages: { placed: 0, preparing: 0, ready: 0, findingRider: 0, onTheWay: 0, deliveredToday: 0 },
  };
  readonly statsCalls: { scope: ZoneScope; todayStart: Date }[] = [];

  private filtered(filter: Omit<ConsoleOrderFilter, "tab">): ConsoleOrderRow[] {
    return this.orders.filter(
      (row) =>
        inScope(filter.scope, row.zoneId) &&
        (!filter.method || row.paymentMethod === filter.method) &&
        matches(filter.q, row.code, row.customerName, row.merchantName),
    );
  }

  rows(filter: ConsoleOrderFilter, window: PageWindow): Promise<ConsoleOrderRow[]> {
    return Promise.resolve(
      page(
        this.filtered(filter).filter((row) => orderInTab(row, filter.tab, filter.now)),
        window,
      ),
    );
  }

  counts(filter: Omit<ConsoleOrderFilter, "tab">): Promise<Record<ConsoleOrderTab, number>> {
    const rows = this.filtered(filter);
    return Promise.resolve(
      countBy(
        CONSOLE_ORDER_TABS,
        (tab) => rows.filter((row) => orderInTab(row, tab, filter.now)).length,
      ),
    );
  }

  stats(input: { scope: ZoneScope; todayStart: Date; now: Date }): Promise<ConsoleOrderStats> {
    this.statsCalls.push({ scope: input.scope, todayStart: input.todayStart });
    return Promise.resolve(this.statsValue);
  }
}

export class FakeManualOrderLookup implements IManualOrderLookup {
  readonly customers = new Map<string, ManualOrderCustomer>();
  readonly stores = new Map<string, string>();

  byPhone(phone: string): Promise<ManualOrderCustomer | null> {
    return Promise.resolve(this.customers.get(phone) ?? null);
  }

  storeZone(merchantId: string): Promise<string | null> {
    return Promise.resolve(this.stores.get(merchantId) ?? null);
  }
}

// ---------------------------------------------------------------------------
// Sales and adjustments
// ---------------------------------------------------------------------------

export function saleInTab(row: ConsoleSalesRow, tab: ConsoleSalesTab): boolean {
  if (tab === "adjustments") return row.kind === "adjustment";
  if (row.kind === "adjustment") return tab === "all";
  switch (tab) {
    case "all":
      return true;
    case "paid":
      return row.status === "paid";
    case "pending":
      return row.status === "pending" || row.status === "processing";
    case "refunded":
      return row.status === "refunded" || row.status === "partially_refunded";
  }
}

export class FakeConsoleSales implements IConsoleSalesQuery {
  readonly sales: ConsoleSalesRow[] = [];
  /** Figures by the `from` instant they were asked for (ISO); missing ones are zero. */
  readonly figuresByFrom = new Map<string, SalesFigures>();
  seriesValue: SalesBucket[] = [];
  readonly seriesCalls: { from: Date; bucket: "day" | "hour" }[] = [];

  private filtered(filter: Omit<ConsoleSalesFilter, "tab">): ConsoleSalesRow[] {
    return this.sales.filter((row) =>
      row.kind === "adjustment"
        ? matches(filter.q, row.reference, row.partyName, row.orderCode)
        : (!filter.method || row.method === filter.method) &&
          matches(filter.q, row.reference, row.orderCode, row.merchantName),
    );
  }

  rows(filter: ConsoleSalesFilter, window: PageWindow): Promise<ConsoleSalesRow[]> {
    return Promise.resolve(
      page(
        this.filtered(filter).filter((row) => saleInTab(row, filter.tab)),
        window,
      ),
    );
  }

  counts(filter: Omit<ConsoleSalesFilter, "tab">): Promise<Record<ConsoleSalesTab, number>> {
    const rows = this.filtered(filter);
    return Promise.resolve(
      countBy(CONSOLE_SALES_TABS, (tab) => rows.filter((row) => saleInTab(row, tab)).length),
    );
  }

  figures(_scope: ZoneScope, from: Date): Promise<SalesFigures> {
    return Promise.resolve(this.figuresByFrom.get(from.toISOString()) ?? EMPTY_SALES_FIGURES);
  }

  series(
    _scope: ZoneScope,
    from: Date,
    _to: Date,
    bucket: "day" | "hour",
  ): Promise<readonly SalesBucket[]> {
    this.seriesCalls.push({ from, bucket });
    return Promise.resolve(this.seriesValue);
  }
}

/** Adjustments with their ledger, in memory; a reversal can only happen once. */
export class FakeLedgerAdjustments implements ILedgerAdjustmentRepository {
  readonly parties_: Record<AdjustmentParty, AdjustmentPartyOption[]> = {
    merchant: [],
    rider: [],
  };
  readonly orderCodes = new Map<string, string>();
  readonly saved: (StoredAdjustment & NewAdjustment)[] = [];
  /** Makes the next reversal lose a race with another reversal. */
  raceOnReverse = false;

  party(type: AdjustmentParty, id: string): Promise<AdjustmentPartyOption | null> {
    return Promise.resolve(this.parties_[type].find((p) => p.id === id) ?? null);
  }

  parties(type: AdjustmentParty, term: string): Promise<AdjustmentPartyOption[]> {
    return Promise.resolve(this.parties_[type].filter((p) => matches(term, p.name, p.detail)));
  }

  orderIdByCode(code: string): Promise<string | null> {
    return Promise.resolve(this.orderCodes.get(code) ?? null);
  }

  adjustment(id: string): Promise<StoredAdjustment | null> {
    return Promise.resolve(this.saved.find((a) => a.id === id) ?? null);
  }

  record(input: NewAdjustment): Promise<{ id: string; reference: string } | null> {
    if (input.reversesId) {
      const original = this.saved.find((a) => a.id === input.reversesId);
      if (this.raceOnReverse || !original || original.reversedById) {
        this.raceOnReverse = false;
        return Promise.resolve(null);
      }
    }
    const id = `adj-${String(this.saved.length + 1)}`;
    const reference = `ADJ-${String(1000 + this.saved.length + 1)}`;
    this.saved.push({ ...input, id, reference, reversedById: null });
    if (input.reversesId) {
      const index = this.saved.findIndex((a) => a.id === input.reversesId);
      const original = this.saved[index];
      if (original) this.saved[index] = { ...original, reversedById: id };
    }
    return Promise.resolve({ id, reference });
  }
}

// ---------------------------------------------------------------------------
// Riders
// ---------------------------------------------------------------------------

export function riderInTab(row: ConsoleRiderRow, tab: ConsoleRiderTab): boolean {
  switch (tab) {
    case "all":
      return true;
    case "online":
      return row.status === "active" && row.isOnline;
    case "pending":
      return row.status === "pending_kyc";
    case "suspended":
      return row.status === "suspended";
  }
}

export class FakeConsoleRiders implements IConsoleRidersQuery {
  readonly riders: (ConsoleRiderRow & { activeOrderId: string | null })[] = [];
  readonly users = new Map<string, string>();
  statsValue: ConsoleRiderStats = {
    online: 0,
    active: 0,
    pending: 0,
    pendingOverTwoDays: 0,
    documentsToReview: 0,
    avgRating: null,
    ratings: 0,
  };

  private filtered(filter: Omit<ConsoleRiderFilter, "tab">): ConsoleRiderRow[] {
    return this.riders.filter(
      (row) =>
        inScope(filter.scope, row.zoneId) &&
        (!filter.vehicle || row.vehicleType === filter.vehicle) &&
        matches(filter.q, row.name, row.phone, row.plateNo),
    );
  }

  rows(filter: ConsoleRiderFilter, window: PageWindow): Promise<ConsoleRiderRow[]> {
    return Promise.resolve(
      page(
        this.filtered(filter).filter((row) => riderInTab(row, filter.tab)),
        window,
      ),
    );
  }

  counts(filter: Omit<ConsoleRiderFilter, "tab">): Promise<Record<ConsoleRiderTab, number>> {
    const rows = this.filtered(filter);
    return Promise.resolve(
      countBy(CONSOLE_RIDER_TABS, (tab) => rows.filter((row) => riderInTab(row, tab)).length),
    );
  }

  stats(): Promise<ConsoleRiderStats> {
    return Promise.resolve(this.statsValue);
  }

  rider(riderId: string): Promise<{ zoneId: string; activeOrderId: string | null } | null> {
    const row = this.riders.find((r) => r.id === riderId);
    return Promise.resolve(row ? { zoneId: row.zoneId, activeOrderId: row.activeOrderId } : null);
  }

  updateProfile(riderId: string, patch: RiderProfilePatch): Promise<boolean> {
    const index = this.riders.findIndex((r) => r.id === riderId);
    const row = this.riders[index];
    if (!row) return Promise.resolve(false);
    this.riders[index] = {
      ...row,
      vehicleType: patch.vehicleType ?? row.vehicleType,
      plateNo: patch.plateNo === undefined ? row.plateNo : patch.plateNo,
      zoneId: patch.zoneId ?? row.zoneId,
    };
    return Promise.resolve(true);
  }

  userIdByPhone(phone: string): Promise<string | null> {
    return Promise.resolve(this.users.get(phone) ?? null);
  }
}

// ---------------------------------------------------------------------------
// Merchants
// ---------------------------------------------------------------------------

export function merchantInTab(row: ConsoleMerchantRow, tab: ConsoleMerchantTab): boolean {
  return tab === "all" || row.status === tab;
}

export class FakeConsoleMerchants implements IConsoleMerchantsQuery {
  readonly merchants: ConsoleMerchantRow[] = [];
  /** The last list filter, to check the windows the service asked for. */
  lastFilter: ConsoleMerchantFilter | null = null;
  statsValue: ConsoleMerchantStats = {
    active: 0,
    newThisMonth: 0,
    pendingApplications: 0,
    oldestApplicationAt: null,
    avgCommissionBps: null,
    minCommissionBps: null,
    maxCommissionBps: null,
    avgPrepMinutes: null,
    avgPrepMinutesBefore: null,
  };
  readonly patches: { merchantId: string; patch: MerchantProfilePatch }[] = [];
  /** Makes the next profile update lose a race. */
  raceOnUpdate = false;

  private filtered(filter: Omit<ConsoleMerchantFilter, "tab">): ConsoleMerchantRow[] {
    return this.merchants.filter(
      (row) =>
        inScope(filter.scope, row.zoneId) &&
        (!filter.category || row.category === filter.category) &&
        matches(filter.q, row.name, row.ownerName),
    );
  }

  rows(filter: ConsoleMerchantFilter, window: PageWindow): Promise<ConsoleMerchantRow[]> {
    this.lastFilter = filter;
    return Promise.resolve(
      page(
        this.filtered(filter).filter((row) => merchantInTab(row, filter.tab)),
        window,
      ),
    );
  }

  counts(filter: Omit<ConsoleMerchantFilter, "tab">): Promise<Record<ConsoleMerchantTab, number>> {
    const rows = this.filtered(filter);
    return Promise.resolve(
      countBy(CONSOLE_MERCHANT_TABS, (tab) => rows.filter((row) => merchantInTab(row, tab)).length),
    );
  }

  stats(): Promise<ConsoleMerchantStats> {
    return Promise.resolve(this.statsValue);
  }

  storeZone(merchantId: string): Promise<string | null> {
    const row = this.merchants.find((m) => m.kind === "store" && m.id === merchantId);
    return Promise.resolve(row?.zoneId ?? null);
  }

  updateProfile(merchantId: string, patch: MerchantProfilePatch): Promise<boolean> {
    if (this.raceOnUpdate) {
      this.raceOnUpdate = false;
      return Promise.resolve(false);
    }
    this.patches.push({ merchantId, patch });
    const index = this.merchants.findIndex((m) => m.id === merchantId);
    const row = this.merchants[index];
    if (!row) return Promise.resolve(false);
    this.merchants[index] = {
      ...row,
      name: patch.name ?? row.name,
      category: patch.category ?? row.category,
    };
    return Promise.resolve(true);
  }
}

// ---------------------------------------------------------------------------
// Payouts
// ---------------------------------------------------------------------------

const PAYOUT_TAB_STATUS: Record<Exclude<ConsolePayoutTab, "all">, string> = {
  scheduled: "draft",
  processing: "approved",
  paid: "paid",
  on_hold: "failed",
};

export function payoutInTab(row: ConsolePayoutRow, tab: ConsolePayoutTab): boolean {
  return tab === "all" || row.status === PAYOUT_TAB_STATUS[tab];
}

export class FakeConsolePayouts implements IConsolePayoutsQuery {
  readonly payouts: ConsolePayoutRow[] = [];
  statsValue: Omit<ConsolePayoutStats, "nextWeek"> = {
    dueCentavos: 0,
    duePayees: 0,
    releasedTodayCentavos: 0,
    releasedToday: 0,
    onHold: 0,
  };

  private filtered(filter: Omit<ConsolePayoutFilter, "tab">): ConsolePayoutRow[] {
    return this.payouts.filter(
      (row) =>
        (!filter.party || row.partyType === filter.party) &&
        (!filter.method || row.account?.method === filter.method) &&
        matches(filter.q, row.partyName, row.code),
    );
  }

  rows(filter: ConsolePayoutFilter, window: PageWindow): Promise<ConsolePayoutRow[]> {
    return Promise.resolve(
      page(
        this.filtered(filter).filter((row) => payoutInTab(row, filter.tab)),
        window,
      ),
    );
  }

  counts(filter: Omit<ConsolePayoutFilter, "tab">): Promise<Record<ConsolePayoutTab, number>> {
    const rows = this.filtered(filter);
    return Promise.resolve(
      countBy(CONSOLE_PAYOUT_TABS, (tab) => rows.filter((row) => payoutInTab(row, tab)).length),
    );
  }

  stats(): Promise<Omit<ConsolePayoutStats, "nextWeek">> {
    return Promise.resolve(this.statsValue);
  }
}
