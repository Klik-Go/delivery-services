import type { CsvFile } from "../finance/payout-service";
import { toCsv, type CsvCell } from "../shared/csv";
import { formatManilaDateTime, manilaDate } from "../shared/time";
import type { ConsoleMerchantRow } from "./merchants";
import type { ConsoleOrderRow } from "./orders";
import type { ConsolePayoutRow } from "./payouts";
import type { ConsoleRiderRow } from "./riders";
import type { ConsoleSalesRow } from "./sales";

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
