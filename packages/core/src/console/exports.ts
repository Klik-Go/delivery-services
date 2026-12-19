import type { CsvFile } from "../finance/payout-service";
import { toCsv, type CsvCell } from "../shared/csv";
import { formatManilaDateTime, manilaDate } from "../shared/time";
import type { ConsoleAreaRow } from "./areas";
import type { ConsoleLogRow } from "./logs";
import type { ConsoleMerchantRow } from "./merchants";
import type { ConsoleOrderRow } from "./orders";
import type { ConsolePayoutRow } from "./payouts";
import type { ConsolePromoRow } from "./promos";
import type { ConsoleRiderRow } from "./riders";
import type { ConsoleRoleRow } from "./roles";
import type { ConsoleUserRow } from "./users";
import type { ConsoleSalesRow } from "./sales";
import type { ConsoleTagRow } from "./tags";

/*
 * The console's CSV downloads. One builder per list, so the columns match what the screen shows
 * and a spreadsheet can total the peso columns (amounts stay bare numbers, see toCsv).
 */

const when = (at: Date | null): string | null => (at ? formatManilaDateTime(at) : null);

const file = (list: string, now: Date, header: readonly string[], rows: CsvCell[][]): CsvFile => ({
  filename: `klikgo-${list}-${manilaDate(now)}.csv`,
  body: toCsv(header, rows),
});

/** The orders list: one line per order. */
export function ordersCsv(rows: readonly ConsoleOrderRow[], now: Date): CsvFile {
  return file(
    "orders",
    now,
    [
      "Order",
      "Status",
      "Placed (Manila)",
      "Scheduled for (Manila)",
      "Customer",
      "Store",
      "Rider",
      "Zone",
      "Payment",
      "Payment status",
      "Total (PHP)",
    ],
    rows.map((r) => [
      r.code,
      r.status,
      when(r.placedAt),
      when(r.scheduledFor),
      r.customerName,
      r.merchantName,
      r.riderName,
      r.zoneName,
      r.paymentMethod,
      r.paymentStatus,
      { centavos: r.totalCentavos },
    ]),
  );
}

/** Sales and ledger adjustments; adjustments carry a signed amount in their own column. */
export function salesCsv(rows: readonly ConsoleSalesRow[], now: Date): CsvFile {
  return file(
    "sales",
    now,
    [
      "Reference",
      "Kind",
      "Date (Manila)",
      "Order",
      "Store or party",
      "Zone",
      "Method",
      "Status",
      "Gross (PHP)",
      "Commission (PHP)",
      "Refunded (PHP)",
      "Adjustment (PHP)",
      "Reason",
    ],
    rows.map((r): CsvCell[] =>
      r.kind === "order"
        ? [
            r.reference,
            "Sale",
            when(r.placedAt),
            r.orderCode,
            r.merchantName,
            r.zoneName,
            r.method,
            r.status,
            { centavos: r.totalCentavos },
            r.commissionCentavos === null ? null : { centavos: r.commissionCentavos },
            { centavos: r.refundedCentavos },
            null,
            null,
          ]
        : [
            r.reference,
            r.amountCentavos >= 0 ? "Credit" : "Charge",
            when(r.createdAt),
            r.orderCode,
            `${r.partyName} (${r.partyType === "merchant" ? "store" : "rider"})`,
            null,
            null,
            r.reversedByReference ? `Reversed by ${r.reversedByReference}` : "Posted",
            null,
            null,
            null,
            { centavos: r.amountCentavos },
            r.reason,
          ],
    ),
  );
}

/** Riders, without phone numbers: the download leaves the console, the phone stays in it. */
export function ridersCsv(rows: readonly ConsoleRiderRow[], now: Date): CsvFile {
  return file(
    "riders",
    now,
    [
      "Rider ID",
      "Name",
      "Zone",
      "Vehicle",
      "Plate",
      "Status",
      "Online",
      "Deliveries today",
      "Rating",
      "Ratings",
      "Documents",
      "Applied (Manila)",
    ],
    rows.map((r) => [
      r.id,
      r.name,
      r.zoneName,
      r.vehicleType,
      r.plateNo,
      r.status,
      r.isOnline ? "yes" : "no",
      r.deliveriesToday,
      r.ratingCount > 0 ? r.ratingAvg.toFixed(2) : null,
      r.ratingCount,
      r.documents,
      when(r.appliedAt),
    ]),
  );
}

/** Stores and pending partner applications. */
export function merchantsCsv(rows: readonly ConsoleMerchantRow[], now: Date): CsvFile {
  return file(
    "merchants",
    now,
    [
      "ID",
      "Kind",
      "Name",
      "Category",
      "Owner",
      "Zone",
      "Status",
      "Commission (%)",
      "Rating",
      "Orders (30 days)",
      "Missed orders (strike window)",
      "Joined (Manila)",
    ],
    rows.map((r) => [
      r.id,
      r.kind === "store" ? "Store" : "Application",
      r.name,
      r.category,
      r.ownerName,
      r.zoneName,
      r.status,
      r.commissionBps === null ? null : (r.commissionBps / 100).toFixed(2),
      r.ratingAvg === null ? null : r.ratingAvg.toFixed(2),
      r.orders30d,
      r.kind === "store" ? r.strikes : null,
      when(r.createdAt),
    ]),
  );
}

/** Payouts with their week and status; account numbers stay in the transfer list export. */
export function payoutsCsv(rows: readonly ConsolePayoutRow[], now: Date): CsvFile {
  return file(
    "payouts",
    now,
    [
      "Payout",
      "Type",
      "Name",
      "Week start",
      "Week end",
      "Status",
      "Method",
      "Earnings (PHP)",
      "Cash netted (PHP)",
      "Amount (PHP)",
      "Reference",
      "Paid (Manila)",
    ],
    rows.map((r) => [
      r.code,
      r.partyType === "merchant" ? "Store" : "Rider",
      r.partyName,
      r.periodStart,
      r.periodEnd,
      r.status,
      r.account?.method ?? null,
      { centavos: r.earningsCentavos },
      { centavos: r.cashNettedCentavos },
      { centavos: r.amountCentavos },
      r.reference,
      when(r.paidAt),
    ]),
  );
}

/** Product tags with how widely each is used. */
export function tagsCsv(rows: readonly ConsoleTagRow[], now: Date): CsvFile {
  return file(
    "product-tags",
    now,
    ["Tag", "Slug", "Type", "Colour", "Visibility", "Products", "Stores", "Updated (Manila)"],
    rows.map((r) => [
      r.name,
      r.slug,
      r.type,
      r.color,
      r.archivedAt ? "archived" : r.isVisible ? "visible" : "hidden",
      r.products,
      r.merchants,
      when(r.updatedAt),
    ]),
  );
}

/** Campaign codes with their limits, use and cost. */
export function promosCsv(rows: readonly ConsolePromoRow[], now: Date): CsvFile {
  return file(
    "promo-codes",
    now,
    [
      "Code",
      "Status",
      "Type",
      "Percent off",
      "Amount off (PHP)",
      "Cap (PHP)",
      "Min. spend (PHP)",
      "Uses",
      "Use limit",
      "Per customer",
      "Discount given (PHP)",
      "Budget (PHP)",
      "Starts (Manila)",
      "Ends (Manila)",
      "Area",
      "Store",
    ],
    rows.map((r) => [
      r.code,
      r.status,
      r.type,
      r.discountBps === null ? null : r.discountBps / 100,
      r.discountCentavos === null ? null : { centavos: r.discountCentavos },
      r.maxDiscountCentavos === null ? null : { centavos: r.maxDiscountCentavos },
      { centavos: r.minSubtotalCentavos },
      r.redemptions,
      r.maxRedemptions,
      r.perUserLimit,
      { centavos: r.discountGivenCentavos },
      r.budgetCentavos === null ? null : { centavos: r.budgetCentavos },
      when(r.startsAt),
      when(r.endsAt),
      r.zoneName ?? "All areas",
      r.merchantName,
    ]),
  );
}

/** Allowed areas with their fees and who serves them. */
export function areasCsv(rows: readonly ConsoleAreaRow[], now: Date): CsvFile {
  return file(
    "areas",
    now,
    [
      "Area",
      "City",
      "Region",
      "Type",
      "Status",
      "Launches on",
      "Base fee (PHP)",
      "Per km (PHP)",
      "Radius (km)",
      "Riders online",
      "Riders",
      "Stores",
      "Coordinator",
    ],
    rows.map((r) => [
      r.name,
      r.city,
      r.region,
      r.zoneType,
      r.status,
      r.launchesOn,
      { centavos: r.baseFeeCentavos },
      { centavos: r.perKmCentavos },
      r.maxRadiusKm,
      r.ridersOnline,
      r.riders,
      r.merchants,
      r.coordinatorName,
    ]),
  );
}

/** Roles with who holds them and what they may do. */
export function rolesCsv(rows: readonly ConsoleRoleRow[], now: Date): CsvFile {
  return file(
    "roles",
    now,
    ["Role", "Type", "Base role", "Scope", "People", "Permissions", "Updated (Manila)"],
    rows.map((r) => [
      r.name,
      r.builtIn
        ? "built-in"
        : r.module
          ? "ready-made"
          : r.archivedAt
            ? "custom (archived)"
            : "custom",
      r.baseRole,
      r.scope,
      r.users,
      r.permissions.join(" "),
      when(r.updatedAt),
    ]),
  );
}

/** People who can sign in to staff tools: roles, two-step sign-in and status (no phone numbers). */
export function usersCsv(rows: readonly ConsoleUserRow[], now: Date): CsvFile {
  return file(
    "users",
    now,
    ["Name", "Email", "Roles", "Two-step sign-in", "Last active (Manila)", "Status"],
    rows.map((r) => [
      r.name,
      r.email,
      r.grants.map((g) => g.consoleRoleName ?? g.role).join("; "),
      r.twoStep === null ? "not used" : r.twoStep ? "on" : "off",
      when(r.lastActiveAt),
      r.status,
    ]),
  );
}

/** The activity log: who did what to which record, from where. */
export function logsCsv(rows: readonly ConsoleLogRow[], now: Date): CsvFile {
  return file(
    "activity-log",
    now,
    ["Time (Manila)", "Person", "Role", "Action", "Record", "IP address", "Level", "Reason"],
    rows.map((r) => [
      when(r.at),
      r.actorName ?? (r.actorId ? null : "System"),
      r.actorRole,
      r.action,
      r.entityLabel ?? r.entityType,
      r.ip,
      r.level,
      typeof r.meta["reason"] === "string" ? r.meta["reason"] : null,
    ]),
  );
}
