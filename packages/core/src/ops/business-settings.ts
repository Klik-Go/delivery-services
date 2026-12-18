/**
 * The business numbers an admin edits on the Settings page (Phase 14.6), as the services use
 * them. Stored in feature_flags (`order_times`, `merchant_sla`, `unpaid_orders`,
 * `rider_coaching`, `stores`); rider pay and Pabili keep their own settings ports.
 */
export interface BusinessSettings {
  readonly orderTimes: {
    /** The store confirms within this many seconds (`merchant_sla.cancel_after_s`). */
    readonly confirmSeconds: number;
    /** Used when a store did not give a prep time. */
    readonly defaultPrepMinutes: number;
    /** A ready order is picked up within this many minutes. */
    readonly pickupMinutes: number;
    /** Delivery takes at most this many minutes after pickup. */
    readonly rideMinutes: number;
    /** The whole order, placed → delivered, on the dashboard. */
    readonly targetMinutes: number;
  };
  /** An online order still unpaid after this many minutes is cancelled (the database does it). */
  readonly unpaidCancelMinutes: number;
  /** Riders below `minRating` with at least `minRatings` ratings are listed for coaching. */
  readonly coaching: { readonly minRating: number; readonly minRatings: number };
  readonly stores: {
    /** The rate a new store gets when the approver does not set one. */
    readonly defaultCommissionBps: number;
    /** Coordinators are alerted when a store reaches this many missed confirmations… */
    readonly strikeAlertCount: number;
    /** …within this many days. */
    readonly strikeWindowDays: number;
  };
}

/** Today's values (docs/BUSINESS.md, OPEN_QUESTIONS answers of 2026-12-18). */
export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  orderTimes: {
    confirmSeconds: 180,
    defaultPrepMinutes: 15,
    pickupMinutes: 10,
    rideMinutes: 30,
    targetMinutes: 35,
  },
  unpaidCancelMinutes: 25,
  coaching: { minRating: 3.5, minRatings: 5 },
  stores: { defaultCommissionBps: 2000, strikeAlertCount: 3, strikeWindowDays: 7 },
};

/** Reads the current settings (cached briefly by the adapter; a change applies without a deploy). */
export interface IBusinessSettings {
  current(): Promise<BusinessSettings>;
}
