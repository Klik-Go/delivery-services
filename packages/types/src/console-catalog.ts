import { z } from "zod";
import {
  optionalEnum,
  OptionalIdSchema,
  RecordPageSchema,
  RecordSearchSchema,
} from "./console-records";
import { PRODUCT_TAG_COLORS, PRODUCT_TAG_TYPES, PROMO_TYPES, ZONE_TYPES } from "./domain";
import { LngLatSchema, OpsReasonSchema } from "./ops";

/*
 * Admin console, Phase 14.2c: Product tags, Promo codes and Allowed areas. The lists share the
 * records kit's query shape (tab, search, filters, page); every change that can hurt carries a
 * reason, which lands in the activity log.
 */

/** A change that needs a reason (archive, restore, pause, resume). */
export const ConsoleReasonSchema = z.object({ reason: OpsReasonSchema });
export type ConsoleReasonInput = z.infer<typeof ConsoleReasonSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

// ---------------------------------------------------------------------------
// Product tags
// ---------------------------------------------------------------------------

export const CONSOLE_TAG_TABS = ["all", ...PRODUCT_TAG_TYPES, "archived"] as const;
export type ConsoleTagTab = (typeof CONSOLE_TAG_TABS)[number];

/** GET /api/admin/console/tags */
export const ConsoleTagsQuerySchema = z.object({
  tab: z.enum(CONSOLE_TAG_TABS).default("all"),
  q: RecordSearchSchema,
  visibility: optionalEnum(["visible", "hidden"] as const),
  page: RecordPageSchema,
});
export type ConsoleTagsQuery = z.infer<typeof ConsoleTagsQuerySchema>;

/** The URL-safe name customers' filters use ("best-seller"). */
export const TagSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Use at least 2 characters.")
  .max(48, "Keep the slug under 48 characters.")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single dashes.");

const TagNameSchema = z.string().trim().min(2, "Name the tag.").max(40);

/** POST /api/admin/console/tags — the slug is made from the name when left out. */
export const ProductTagCreateSchema = z.object({
  name: TagNameSchema,
  slug: TagSlugSchema.optional().or(z.literal("").transform(() => undefined)),
  type: z.enum(PRODUCT_TAG_TYPES),
  color: z.enum(PRODUCT_TAG_COLORS),
  isVisible: z.boolean().default(true),
  description: optionalText(200),
});
export type ProductTagCreateInput = z.infer<typeof ProductTagCreateSchema>;

/** PATCH /api/admin/console/tags/:id */
export const ProductTagUpdateSchema = z
  .object({
    name: TagNameSchema.optional(),
    slug: TagSlugSchema.optional(),
    type: z.enum(PRODUCT_TAG_TYPES).optional(),
    color: z.enum(PRODUCT_TAG_COLORS).optional(),
    isVisible: z.boolean().optional(),
    /** Empty clears it. */
    description: z.string().trim().max(200).nullable().optional(),
  })
  .refine((patch) => Object.values(patch).some((v) => v !== undefined), "Nothing to change.");
export type ProductTagUpdateInput = z.infer<typeof ProductTagUpdateSchema>;

// ---------------------------------------------------------------------------
// Promo codes
// ---------------------------------------------------------------------------

export const CONSOLE_PROMO_TABS = ["all", "active", "scheduled", "paused", "expired"] as const;
export type ConsolePromoTab = (typeof CONSOLE_PROMO_TABS)[number];

/** GET /api/admin/console/promos */
export const ConsolePromosQuerySchema = z.object({
  tab: z.enum(CONSOLE_PROMO_TABS).default("all"),
  q: RecordSearchSchema,
  zoneId: OptionalIdSchema,
  discount: optionalEnum(PROMO_TYPES),
  page: RecordPageSchema,
});
export type ConsolePromosQuery = z.infer<typeof ConsolePromosQuerySchema>;

const peso = z.number().int().positive().max(100_000_000);

/**
 * PATCH /api/admin/console/promos/:id — the code and its discount type stay as created (customers
 * may have saved the code); amounts, limits, dates and area can change. Null clears a limit.
 */
export const PromoUpdateSchema = z
  .object({
    description: z.string().trim().max(120).nullable().optional(),
    discountCentavos: peso.optional(),
    discountBps: z.number().int().min(1).max(10_000).optional(),
    maxDiscountCentavos: peso.nullable().optional(),
    minSubtotalCentavos: z.number().int().min(0).max(100_000_000).optional(),
    startsAt: z.iso.datetime({ offset: true }).optional(),
    endsAt: z.iso.datetime({ offset: true }).optional(),
    maxRedemptions: z.number().int().positive().nullable().optional(),
    perUserLimit: z.number().int().min(1).max(20).optional(),
    budgetCentavos: peso.nullable().optional(),
    zoneId: z.uuid().nullable().optional(),
    reason: OpsReasonSchema,
  })
  .refine(
    ({ reason: _reason, ...patch }) => Object.values(patch).some((v) => v !== undefined),
    "Nothing to change.",
  );
export type PromoUpdateInput = z.infer<typeof PromoUpdateSchema>;

// ---------------------------------------------------------------------------
// Allowed areas
// ---------------------------------------------------------------------------

export const AREA_STATUSES = ["live", "paused", "coming_soon"] as const;
export type AreaStatus = (typeof AREA_STATUSES)[number];

export const CONSOLE_AREA_TABS = ["all", ...AREA_STATUSES] as const;
export type ConsoleAreaTab = (typeof CONSOLE_AREA_TABS)[number];

/** GET /api/admin/console/areas */
export const ConsoleAreasQuerySchema = z.object({
  tab: z.enum(CONSOLE_AREA_TABS).default("all"),
  q: RecordSearchSchema,
  region: RecordSearchSchema,
  zoneType: optionalEnum(ZONE_TYPES),
  page: RecordPageSchema,
});
export type ConsoleAreasQuery = z.infer<typeof ConsoleAreasQuerySchema>;

const PlaceSchema = z.string().trim().min(2).max(80);
const centavos = z.number().int().min(0).max(1_000_000);
/** A calendar day (Asia/Manila), e.g. 2027-01-15. */
const DaySchema = z.iso.date();

/** POST /api/admin/console/areas — a new zone with its outline, fees and launch state. */
export const AreaCreateSchema = z
  .object({
    name: PlaceSchema,
    city: PlaceSchema,
    region: PlaceSchema,
    zoneType: z.enum(ZONE_TYPES),
    baseFeeCentavos: centavos,
    perKmCentavos: centavos,
    maxRadiusKm: z.number().min(0.5).max(60),
    status: z.enum(AREA_STATUSES),
    launchesOn: DaySchema.optional().or(z.literal("").transform(() => undefined)),
    ring: z
      .array(LngLatSchema)
      .min(3, "Draw at least 3 corners.")
      .max(200, "Use at most 200 corners."),
  })
  .superRefine((area, ctx) => {
    if (area.status === "coming_soon" && !area.launchesOn) {
      ctx.addIssue({ code: "custom", path: ["launchesOn"], message: "Pick the launch day." });
    }
  });
export type AreaCreateInput = z.infer<typeof AreaCreateSchema>;

/** PATCH /api/admin/console/areas/:id — status has its own routes (pause, resume). */
export const AreaUpdateSchema = z
  .object({
    name: PlaceSchema.optional(),
    city: PlaceSchema.optional(),
    region: PlaceSchema.optional(),
    zoneType: z.enum(ZONE_TYPES).optional(),
    baseFeeCentavos: centavos.optional(),
    perKmCentavos: centavos.optional(),
    maxRadiusKm: z.number().min(0.5).max(60).optional(),
    /** Null clears it; only paused areas with a future day read as "coming soon". */
    launchesOn: DaySchema.nullable().optional(),
    reason: OpsReasonSchema,
  })
  .refine(
    ({ reason: _reason, ...patch }) => Object.values(patch).some((v) => v !== undefined),
    "Nothing to change.",
  );
export type AreaUpdateInput = z.infer<typeof AreaUpdateSchema>;
