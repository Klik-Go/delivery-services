import { z } from "zod";
import { CartLineSchema } from "./discovery";
import { MERCHANT_CATEGORIES, PAYMENT_METHODS, VEHICLE_TYPES } from "./domain";
import { OpsReasonSchema } from "./ops";

/** Rows per page on every console list (Orders, Sales, Riders, Merchants, Payouts). */
export const CONSOLE_PAGE_SIZE = 20;

/** A list search box: optional, trimmed, no control characters. Empty means "no search". */
export const RecordSearchSchema = z
  .string()
  .trim()
  .max(64)
  .refine(
    (value) => [...value].every((char) => char.charCodeAt(0) > 0x1f && char.charCodeAt(0) !== 0x7f),
    "Invalid search.",
  )
  .optional()
  .transform((value) => (value ? value : undefined));

/** A list page number (1-based). */
export const RecordPageSchema = z.coerce.number().int().min(1).max(10_000).default(1);
/** Query-string uuids: an empty string (an "All" select) means no filter. */
export const OptionalIdSchema = z
  .union([z.uuid(), z.literal("")])
  .optional()
  .transform((value) => (value ? value : undefined));
/** A query-string enum filter: an empty string (an "All" select) means no filter. */
export const optionalEnum = <T extends readonly [string, ...string[]]>(
  values: T,
): z.ZodType<T[number] | undefined, T[number] | "" | undefined> =>
  z
    .union([z.enum(values), z.literal("")])
    .optional()
    .transform((value) => (value ? value : undefined));

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export const CONSOLE_ORDER_TABS = ["all", "live", "scheduled", "delivered", "cancelled"] as const;
export type ConsoleOrderTab = (typeof CONSOLE_ORDER_TABS)[number];

/** GET /api/admin/orders */
export const ConsoleOrdersQuerySchema = z.object({
  tab: z.enum(CONSOLE_ORDER_TABS).default("all"),
  q: RecordSearchSchema,
  zoneId: OptionalIdSchema,
  method: optionalEnum(PAYMENT_METHODS),
  page: RecordPageSchema,
});
export type ConsoleOrdersQuery = z.infer<typeof ConsoleOrdersQuerySchema>;

/** Mobile numbers as people type them: digits, spaces, dashes and an optional leading +. */
export const ConsolePhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 -]{7,20}$/, "Enter a mobile number, e.g. 0917 555 0142.");

/**
 * POST /api/admin/orders — a phone order placed for an existing customer. It goes through the
 * same checkout as the app (prices from the server, cash on delivery, the customer's own saved
 * address), so a manual order can never carry a made-up total.
 */
export const ManualOrderSchema = z.object({
  customerPhone: ConsolePhoneSchema,
  merchantId: z.uuid(),
  addressId: z.uuid(),
  items: z.array(CartLineSchema).min(1, "Add at least one item.").max(50),
  reason: OpsReasonSchema,
});
export type ManualOrderInput = z.infer<typeof ManualOrderSchema>;

/** GET /api/admin/orders/customer?phone= — who is ordering, with their saved addresses. */
export const ManualOrderCustomerQuerySchema = z.object({ phone: ConsolePhoneSchema });

// ---------------------------------------------------------------------------
// Sales and ledger adjustments
// ---------------------------------------------------------------------------

export const CONSOLE_SALES_TABS = ["all", "paid", "pending", "refunded", "adjustments"] as const;
export type ConsoleSalesTab = (typeof CONSOLE_SALES_TABS)[number];
export const CONSOLE_SALES_RANGES = [1, 7, 14, 30] as const;

/** GET /api/admin/sales */
export const ConsoleSalesQuerySchema = z.object({
  tab: z.enum(CONSOLE_SALES_TABS).default("all"),
  q: RecordSearchSchema,
  zoneId: OptionalIdSchema,
  method: optionalEnum(PAYMENT_METHODS),
  days: z.coerce
    .number()
    .int()
    .refine((days) => (CONSOLE_SALES_RANGES as readonly number[]).includes(days))
    .default(14),
  page: RecordPageSchema,
});
export type ConsoleSalesQuery = z.infer<typeof ConsoleSalesQuerySchema>;

/** The biggest single manual adjustment (₱100,000); anything larger is a finance decision. */
export const MAX_ADJUSTMENT_CENTAVOS = 10_000_000;

/**
 * POST /api/admin/sales/adjustments — money KlikGo owes a store or rider on top of their orders
 * ("credit") or takes back ("charge"). It is booked on the ledger and paid or netted at the next
 * weekly settlement; refunds to customers go through the order's refund instead.
 */
export const LedgerAdjustmentSchema = z.object({
  partyType: z.enum(["merchant", "rider"]),
  partyId: z.uuid(),
  direction: z.enum(["credit", "charge"]),
  amountCentavos: z
    .number()
    .int()
    .min(100, "The smallest adjustment is ₱1.")
    .max(MAX_ADJUSTMENT_CENTAVOS, "Adjustments over ₱100,000 need finance sign-off."),
  orderCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{3,20}$/, "Use the order code, e.g. KG-20418.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  reason: OpsReasonSchema,
});
export type LedgerAdjustmentInput = z.infer<typeof LedgerAdjustmentSchema>;

/** POST /api/admin/sales/adjustments/:id/reverse — books the opposite adjustment, once. */
export const ReverseAdjustmentSchema = z.object({ reason: OpsReasonSchema });

/** GET /api/admin/sales/parties?type=&q= — stores or riders to adjust. */
export const AdjustmentPartyQuerySchema = z.object({
  type: z.enum(["merchant", "rider"]),
  q: z.string().trim().min(2).max(64),
});

// ---------------------------------------------------------------------------
// Riders
// ---------------------------------------------------------------------------

export const CONSOLE_RIDER_TABS = ["all", "online", "pending", "suspended"] as const;
export type ConsoleRiderTab = (typeof CONSOLE_RIDER_TABS)[number];

/** GET /api/admin/riders */
export const ConsoleRidersQuerySchema = z.object({
  tab: z.enum(CONSOLE_RIDER_TABS).default("all"),
  q: RecordSearchSchema,
  zoneId: OptionalIdSchema,
  vehicle: optionalEnum(VEHICLE_TYPES),
  page: RecordPageSchema,
});
export type ConsoleRidersQuery = z.infer<typeof ConsoleRidersQuerySchema>;

const PlateSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9 -]{2,10}$/, "Use the plate as printed, e.g. NAB 1234.");

/** PATCH /api/admin/riders/:id — vehicle and home zone (status has its own route). */
export const RiderProfileUpdateSchema = z
  .object({
    vehicleType: z.enum(VEHICLE_TYPES).optional(),
    plateNo: PlateSchema.nullable().optional(),
    zoneId: z.uuid().optional(),
    reason: OpsReasonSchema,
  })
  .refine(
    (patch) =>
      patch.vehicleType !== undefined || patch.plateNo !== undefined || patch.zoneId !== undefined,
    "Nothing to change.",
  );
export type RiderProfileUpdateInput = z.infer<typeof RiderProfileUpdateSchema>;

/**
 * POST /api/admin/riders — signs up an existing KlikGo account as a rider applicant. They still
 * upload their documents in the rider app, and an admin approves them as usual.
 */
export const ConsoleRiderCreateSchema = z.object({
  phone: ConsolePhoneSchema,
  fullName: z.string().trim().min(2).max(80),
  zoneId: z.uuid(),
  vehicleType: z.enum(VEHICLE_TYPES),
  plateNo: PlateSchema.optional().or(z.literal("").transform(() => undefined)),
  payoutAccountName: z.string().trim().min(2, "Enter the GCash/Maya account name.").max(120),
});
export type ConsoleRiderCreateInput = z.infer<typeof ConsoleRiderCreateSchema>;

// ---------------------------------------------------------------------------
// Merchants
// ---------------------------------------------------------------------------

export const CONSOLE_MERCHANT_TABS = ["all", "active", "pending", "suspended"] as const;
export type ConsoleMerchantTab = (typeof CONSOLE_MERCHANT_TABS)[number];

/** GET /api/admin/stores */
export const ConsoleMerchantsQuerySchema = z.object({
  tab: z.enum(CONSOLE_MERCHANT_TABS).default("all"),
  q: RecordSearchSchema,
  zoneId: OptionalIdSchema,
  category: optionalEnum(MERCHANT_CATEGORIES),
  page: RecordPageSchema,
});
export type ConsoleMerchantsQuery = z.infer<typeof ConsoleMerchantsQuerySchema>;

/** PATCH /api/admin/stores/:id — the store's listing details (status and commission have routes). */
export const MerchantProfileUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    category: z.enum(MERCHANT_CATEGORIES).optional(),
    phone: ConsolePhoneSchema.optional(),
    addressLine: z.string().trim().min(3).max(200).optional(),
    reason: OpsReasonSchema,
  })
  .refine(
    (patch) =>
      patch.name !== undefined ||
      patch.category !== undefined ||
      patch.phone !== undefined ||
      patch.addressLine !== undefined,
    "Nothing to change.",
  );
export type MerchantProfileUpdateInput = z.infer<typeof MerchantProfileUpdateSchema>;

// ---------------------------------------------------------------------------
// Payouts
// ---------------------------------------------------------------------------

export const CONSOLE_PAYOUT_TABS = ["all", "scheduled", "processing", "paid", "on_hold"] as const;
export type ConsolePayoutTab = (typeof CONSOLE_PAYOUT_TABS)[number];

/** GET /api/admin/finance/payouts/list */
export const ConsolePayoutsQuerySchema = z.object({
  tab: z.enum(CONSOLE_PAYOUT_TABS).default("all"),
  q: RecordSearchSchema,
  party: optionalEnum(["merchant", "rider"] as const),
  method: optionalEnum(["gcash", "maya", "bank"] as const),
  page: RecordPageSchema,
});
export type ConsolePayoutsQuery = z.infer<typeof ConsolePayoutsQuerySchema>;
