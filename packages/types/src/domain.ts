import { z } from "zod";

/**
 * Domain enums shared by the BFF, clients and tests. Each mirrors a Postgres enum in
 * supabase/migrations; packages/db/test/enums.db.test.ts fails if the two drift apart.
 */

/** Roles a user can hold (many per user, via user_roles). */
export const APP_ROLES = [
  "customer",
  "rider",
  "merchant_owner",
  "merchant_staff",
  "coordinator",
  "admin",
] as const;
export const AppRoleSchema = z.enum(APP_ROLES);
export type AppRole = z.infer<typeof AppRoleSchema>;

/** Account state of a person (profiles.status). */
export const PROFILE_STATUSES = ["active", "suspended", "deleted"] as const;
export const ProfileStatusSchema = z.enum(PROFILE_STATUSES);
export type ProfileStatus = z.infer<typeof ProfileStatusSchema>;

/** Order lifecycle (docs/BUSINESS.md §5.2, docs/ARCHITECTURE.md §4). */
export const ORDER_STATUSES = [
  "awaiting_payment",
  "placed",
  "accepted",
  "preparing",
  "ready",
  "picked_up",
  "delivered",
  "rejected",
  "cancelled",
  "failed_delivery",
] as const;
export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

/** Rider dispatch state, separate from the order status. */
export const DISPATCH_STATUSES = [
  "unassigned",
  "offered",
  "assigned",
  "at_store",
  "picked_up",
] as const;
export const DispatchStatusSchema = z.enum(DISPATCH_STATUSES);
export type DispatchStatus = z.infer<typeof DispatchStatusSchema>;

export const PAYMENT_METHODS = ["gcash", "maya", "card", "qrph", "cod"] as const;
export const PaymentMethodSchema = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const PAYMENT_STATUSES = [
  "pending",
  "processing",
  "paid",
  "failed",
  "refunded",
  "partially_refunded",
] as const;
export const PaymentStatusSchema = z.enum(PAYMENT_STATUSES);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const MERCHANT_CATEGORIES = ["food", "grocery", "pharmacy"] as const;
export const MerchantCategorySchema = z.enum(MERCHANT_CATEGORIES);
export type MerchantCategory = z.infer<typeof MerchantCategorySchema>;

export const MERCHANT_STATUSES = ["pending", "active", "suspended"] as const;
export const MerchantStatusSchema = z.enum(MERCHANT_STATUSES);
export type MerchantStatus = z.infer<typeof MerchantStatusSchema>;

export const VEHICLE_TYPES = ["motorcycle", "bicycle", "tricycle"] as const;
export const VehicleTypeSchema = z.enum(VEHICLE_TYPES);
export type VehicleType = z.infer<typeof VehicleTypeSchema>;

export const RIDER_STATUSES = ["pending_kyc", "active", "suspended"] as const;
export const RiderStatusSchema = z.enum(RIDER_STATUSES);
export type RiderStatus = z.infer<typeof RiderStatusSchema>;

/** Zone types and their service radius bands in km (docs/BUSINESS.md §5.5). */
export const ZONE_TYPES = ["barangay", "city", "provincial"] as const;
export const ZoneTypeSchema = z.enum(ZONE_TYPES);
export type ZoneType = z.infer<typeof ZoneTypeSchema>;
export const ZONE_RADIUS_KM: Readonly<Record<ZoneType, { min: number; max: number }>> = {
  barangay: { min: 3, max: 5 },
  city: { min: 8, max: 15 },
  provincial: { min: 20, max: 40 },
};

export const DISPATCH_OFFER_STATUSES = ["offered", "accepted", "declined", "expired"] as const;
export const DispatchOfferStatusSchema = z.enum(DISPATCH_OFFER_STATUSES);
export type DispatchOfferStatus = z.infer<typeof DispatchOfferStatusSchema>;

export const KYC_DOCUMENT_TYPES = [
  "government_id",
  "drivers_license",
  "vehicle_registration",
  "selfie_with_id",
  "payout_account",
] as const;
export const KycDocumentTypeSchema = z.enum(KYC_DOCUMENT_TYPES);
export type KycDocumentType = z.infer<typeof KycDocumentTypeSchema>;

export const KYC_STATUSES = ["pending", "approved", "rejected"] as const;
export const KycStatusSchema = z.enum(KYC_STATUSES);
export type KycStatus = z.infer<typeof KycStatusSchema>;

/** Double-entry ledger accounts (docs/BUILD_PLAN.md §2 "Data model"). */
export const LEDGER_ACCOUNTS = [
  "gateway_clearing",
  "rider_cash_on_hand",
  "merchant_payable",
  "rider_payable",
  "platform_revenue",
  "gateway_fees",
  "promo_expense",
  "customer_refunds",
  // Phase 5: online payments held for the customer until the order is delivered or refunded.
  "customer_deposits",
  // Phase 10: payouts approved but not yet sent, and Klik Go's own cash (bank and e-wallet).
  "payouts_due",
  "platform_cash",
  // Phase 14: hand-made credits and charges to stores and riders (console Sales screen).
  "manual_adjustments",
] as const;
export const LedgerAccountSchema = z.enum(LEDGER_ACCOUNTS);
export type LedgerAccount = z.infer<typeof LedgerAccountSchema>;

export const LEDGER_PARTIES = ["platform", "merchant", "rider", "customer"] as const;
export const LedgerPartySchema = z.enum(LEDGER_PARTIES);
export type LedgerParty = z.infer<typeof LedgerPartySchema>;

export const PAYOUT_STATUSES = ["draft", "approved", "paid", "failed"] as const;
export const PayoutStatusSchema = z.enum(PAYOUT_STATUSES);
export type PayoutStatus = z.infer<typeof PayoutStatusSchema>;

export const RATING_TARGETS = ["merchant", "rider", "customer"] as const;
export const RatingTargetSchema = z.enum(RATING_TARGETS);
export type RatingTarget = z.infer<typeof RatingTargetSchema>;

export const PROMO_TYPES = ["percent_off", "fixed_off", "free_delivery"] as const;
export const PromoTypeSchema = z.enum(PROMO_TYPES);
export type PromoType = z.infer<typeof PromoTypeSchema>;

export const NOTIFICATION_CHANNELS = ["push", "sms", "in_app", "email"] as const;
export const NotificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

export const FEE_RULE_KINDS = ["delivery_distance_band", "small_order_fee", "service_fee"] as const;
export const FeeRuleKindSchema = z.enum(FEE_RULE_KINDS);
export type FeeRuleKind = z.infer<typeof FeeRuleKindSchema>;

export const MERCHANT_APPLICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export const MerchantApplicationStatusSchema = z.enum(MERCHANT_APPLICATION_STATUSES);
export type MerchantApplicationStatus = z.infer<typeof MerchantApplicationStatusSchema>;

export const REFUND_STATUSES = ["pending", "succeeded", "failed"] as const;
export const RefundStatusSchema = z.enum(REFUND_STATUSES);
export type RefundStatus = z.infer<typeof RefundStatusSchema>;

/** Store order, or Pabili: a rider buys a free-text shopping list with cash (Phase 13). */
export const ORDER_KINDS = ["store", "pabili"] as const;
export const OrderKindSchema = z.enum(ORDER_KINDS);
export type OrderKind = z.infer<typeof OrderKindSchema>;

/** A line on a Pabili shopping list, as the rider marks it at the store. */
export const PABILI_ITEM_STATUSES = ["pending", "bought", "unavailable"] as const;
export const PabiliItemStatusSchema = z.enum(PABILI_ITEM_STATUSES);
export type PabiliItemStatus = z.infer<typeof PabiliItemStatusSchema>;

/** Which conversation of an order: the customer with the store, or with the rider (Phase 14.4). */
export const CHAT_CHANNELS = ["store", "rider"] as const;
export const ChatChannelSchema = z.enum(CHAT_CHANNELS);
export type ChatChannel = z.infer<typeof ChatChannelSchema>;

/** Who wrote a chat message: the order's customer, the store's team or the rider. */
export const CHAT_SIDES = ["customer", "store", "rider"] as const;
export const ChatSideSchema = z.enum(CHAT_SIDES);
export type ChatSide = z.infer<typeof ChatSideSchema>;

/** How a masked call request ended at the calling provider (no phone numbers are kept). */
export const CALL_REQUEST_STATUSES = ["connecting", "unavailable", "failed"] as const;
export const CallRequestStatusSchema = z.enum(CALL_REQUEST_STATUSES);
export type CallRequestStatus = z.infer<typeof CallRequestStatusSchema>;

/** What a product tag describes (admin console → Product tags). */
export const PRODUCT_TAG_TYPES = ["cuisine", "dietary", "category", "badge"] as const;
export const ProductTagTypeSchema = z.enum(PRODUCT_TAG_TYPES);
export type ProductTagType = z.infer<typeof ProductTagTypeSchema>;

/** The chip colour a tag gets in the apps; each maps to a design token. */
export const PRODUCT_TAG_COLORS = [
  "purple",
  "indigo",
  "sky",
  "green",
  "amber",
  "pink",
  "red",
  "brown",
] as const;
export const ProductTagColorSchema = z.enum(PRODUCT_TAG_COLORS);
export type ProductTagColor = z.infer<typeof ProductTagColorSchema>;

/** What a customer's support message is about (Phase 14.5, the in-app "Get help" form). */
export const SUPPORT_TOPICS = [
  "order_problem",
  "payment_refund",
  "rider",
  "store",
  "account",
  "other",
] as const;
export const SupportTopicSchema = z.enum(SUPPORT_TOPICS);
export type SupportTopic = z.infer<typeof SupportTopicSchema>;

/** A support message is open until someone in the console marks it resolved. */
export const SUPPORT_MESSAGE_STATUSES = ["open", "resolved"] as const;
export const SupportMessageStatusSchema = z.enum(SUPPORT_MESSAGE_STATUSES);
export type SupportMessageStatus = z.infer<typeof SupportMessageStatusSchema>;

/**
 * Whether a support message reached the Google Sheet: off (no Sheet is set up), copied, or
 * failed (the console can try again).
 */
export const SUPPORT_SHEET_COPIES = ["off", "copied", "failed"] as const;
export const SupportSheetCopySchema = z.enum(SUPPORT_SHEET_COPIES);
export type SupportSheetCopy = z.infer<typeof SupportSheetCopySchema>;

/** The admin console's reports (Phase 14.2e). */
export const REPORT_KINDS = [
  "sales_summary",
  "rider_performance",
  "merchant_performance",
  "promo_performance",
  "area_demand",
  "payout_statement",
] as const;
export const ReportKindSchema = z.enum(REPORT_KINDS);
export type ReportKind = z.infer<typeof ReportKindSchema>;

/** File formats a report can be made in. */
export const REPORT_FORMATS = ["csv", "xlsx", "pdf"] as const;
export const ReportFormatSchema = z.enum(REPORT_FORMATS);
export type ReportFormat = z.infer<typeof ReportFormatSchema>;

/** How often a scheduled report is made. */
export const REPORT_FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export const ReportFrequencySchema = z.enum(REPORT_FREQUENCIES);
export type ReportFrequency = z.infer<typeof ReportFrequencySchema>;

/** How one report run went. */
export const REPORT_RUN_STATUSES = ["running", "delivered", "failed"] as const;
export const ReportRunStatusSchema = z.enum(REPORT_RUN_STATUSES);
export type ReportRunStatus = z.infer<typeof ReportRunStatusSchema>;

/** Every enum above, keyed by its Postgres type name (used by the DB parity test). */
export const POSTGRES_ENUMS: Readonly<Record<string, readonly string[]>> = {
  app_role: APP_ROLES,
  profile_status: PROFILE_STATUSES,
  order_status: ORDER_STATUSES,
  dispatch_status: DISPATCH_STATUSES,
  payment_method: PAYMENT_METHODS,
  payment_status: PAYMENT_STATUSES,
  merchant_category: MERCHANT_CATEGORIES,
  merchant_status: MERCHANT_STATUSES,
  vehicle_type: VEHICLE_TYPES,
  rider_status: RIDER_STATUSES,
  zone_type: ZONE_TYPES,
  dispatch_offer_status: DISPATCH_OFFER_STATUSES,
  kyc_document_type: KYC_DOCUMENT_TYPES,
  kyc_status: KYC_STATUSES,
  ledger_account: LEDGER_ACCOUNTS,
  ledger_party: LEDGER_PARTIES,
  payout_status: PAYOUT_STATUSES,
  rating_target: RATING_TARGETS,
  promo_type: PROMO_TYPES,
  notification_channel: NOTIFICATION_CHANNELS,
  fee_rule_kind: FEE_RULE_KINDS,
  merchant_application_status: MERCHANT_APPLICATION_STATUSES,
  refund_status: REFUND_STATUSES,
  order_kind: ORDER_KINDS,
  pabili_item_status: PABILI_ITEM_STATUSES,
  chat_channel: CHAT_CHANNELS,
  chat_side: CHAT_SIDES,
  call_request_status: CALL_REQUEST_STATUSES,
  product_tag_type: PRODUCT_TAG_TYPES,
  product_tag_color: PRODUCT_TAG_COLORS,
  support_topic: SUPPORT_TOPICS,
  support_message_status: SUPPORT_MESSAGE_STATUSES,
  support_sheet_copy: SUPPORT_SHEET_COPIES,
  report_kind: REPORT_KINDS,
  report_format: REPORT_FORMATS,
  report_frequency: REPORT_FREQUENCIES,
  report_run_status: REPORT_RUN_STATUSES,
};

/**
 * Allowed order status transitions. Mirrors public.order_status_transitions; the database
 * refuses any other change (packages/db/test/orders.db.test.ts checks both agree).
 */
export const ORDER_STATUS_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  awaiting_payment: ["placed", "cancelled"],
  placed: ["accepted", "rejected", "cancelled"],
  accepted: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["picked_up", "cancelled"],
  picked_up: ["delivered", "failed_delivery"],
  delivered: [],
  rejected: [],
  cancelled: [],
  failed_delivery: [],
};

/** Statuses an order may be created in. */
export const INITIAL_ORDER_STATUSES: readonly OrderStatus[] = ["awaiting_payment", "placed"];
