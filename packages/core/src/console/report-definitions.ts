import type { ReportFormat, ReportKind } from "@klikgo/types";

/*
 * The six reports on the console's Reports screen: what each one is called and which columns it
 * has. The database read models fill the rows (packages/adapters), the renderers turn them into
 * CSV, Excel or PDF. Files are written in English for now (OPEN_QUESTIONS Q48).
 */

/** How a column's values are written: text, whole numbers, pesos, and so on. */
export type ReportColumnType =
  "text" | "day" | "count" | "pesos" | "percent" | "minutes" | "rating" | "decimal";

export interface ReportColumn {
  readonly key: string;
  readonly label: string;
  readonly type: ReportColumnType;
  /** Summed on the totals line (counts and pesos only). */
  readonly total?: true;
}

/**
 * One row of a report. Pesos are integer centavos; percent, minutes, rating and decimal are
 * plain numbers shown to one or two decimals; null is an empty cell.
 */
export type ReportRow = Readonly<Record<string, string | number | null>>;

export interface ReportDefinition {
  readonly kind: ReportKind;
  readonly name: string;
  /** The line under the name on the report card. */
  readonly summary: string;
  readonly columns: readonly ReportColumn[];
}

const col = (key: string, label: string, type: ReportColumnType, total?: true): ReportColumn =>
  total ? { key, label, type, total } : { key, label, type };

export const REPORT_DEFINITIONS: Readonly<Record<ReportKind, ReportDefinition>> = {
  sales_summary: {
    kind: "sales_summary",
    name: "Sales summary",
    summary: "Gross, commission, refunds by day",
    columns: [
      col("day", "Day", "day"),
      col("orders", "Orders", "count", true),
      col("gross", "Gross sales", "pesos", true),
      col("deliveryFees", "Delivery fees", "pesos", true),
      col("discounts", "Discounts", "pesos", true),
      col("commission", "KlikGo commission", "pesos", true),
      col("refunds", "Refunds", "pesos", true),
      col("takeRate", "Take rate", "percent"),
    ],
  },
  rider_performance: {
    kind: "rider_performance",
    name: "Rider performance",
    summary: "Deliveries, ratings, late drops",
    columns: [
      col("rider", "Rider", "text"),
      col("area", "Area", "text"),
      col("deliveries", "Deliveries", "count", true),
      col("onTime", "On time", "percent"),
      col("late", "Late drops", "count", true),
      col("rating", "Average rating", "rating"),
      col("ratings", "Ratings", "count", true),
      col("earnings", "Earnings", "pesos", true),
    ],
  },
  merchant_performance: {
    kind: "merchant_performance",
    name: "Merchant performance",
    summary: "Orders, prep time, cancellations",
    columns: [
      col("store", "Store", "text"),
      col("area", "Area", "text"),
      col("orders", "Orders", "count", true),
      col("gross", "Gross sales", "pesos", true),
      col("prepMinutes", "Average prep (min)", "minutes"),
      col("rejected", "Rejected", "count", true),
      col("cancelled", "Cancelled", "count", true),
      col("missed", "Missed confirmations", "count", true),
      col("rating", "Average rating", "rating"),
    ],
  },
  promo_performance: {
    kind: "promo_performance",
    name: "Promo performance",
    summary: "Redemptions, cost, order lift",
    columns: [
      col("code", "Code", "text"),
      col("area", "Area", "text"),
      col("redemptions", "Redemptions", "count", true),
      col("discount", "Discount given", "pesos", true),
      col("orderValue", "Order value", "pesos", true),
      col("averageOrder", "Average order", "pesos"),
    ],
  },
  area_demand: {
    kind: "area_demand",
    name: "Area demand",
    summary: "Orders and rider supply by area",
    columns: [
      col("area", "Area", "text"),
      col("orders", "Orders", "count", true),
      col("delivered", "Delivered", "count", true),
      col("cancelled", "Cancelled", "count", true),
      col("riders", "Riders who delivered", "count"),
      col("ordersPerRider", "Orders per rider", "decimal"),
      col("deliveryMinutes", "Average delivery (min)", "minutes"),
    ],
  },
  payout_statement: {
    kind: "payout_statement",
    name: "Payout statement",
    summary: "What each payee was paid",
    columns: [
      col("payee", "Payee", "text"),
      col("type", "Type", "text"),
      col("week", "Week", "text"),
      col("status", "Status", "text"),
      col("earnings", "Earnings", "pesos", true),
      col("cashNetted", "Cash netted", "pesos", true),
      col("amount", "Amount paid", "pesos", true),
      col("reference", "Reference", "text"),
      col("paidOn", "Paid on", "day"),
    ],
  },
};

/** A report ready to be written out: its heading lines, columns, rows and totals. */
export interface ReportDocument {
  readonly title: string;
  /** "Dec 9 – 15, 2026 · All areas · Made Dec 16, 2026, 7:00 AM". */
  readonly subtitle: string;
  readonly columns: readonly ReportColumn[];
  readonly rows: readonly ReportRow[];
  /** Null when no column totals. */
  readonly totals: ReportRow | null;
}

/** Sums the counts and pesos columns marked for totals; the first column says "Total". */
export function reportTotals(
  columns: readonly ReportColumn[],
  rows: readonly ReportRow[],
): ReportRow | null {
  if (!columns.some((column) => column.total)) return null;
  const totals: Record<string, string | number | null> = {};
  columns.forEach((column, index) => {
    if (index === 0) totals[column.key] = "Total";
    else if (column.total) {
      totals[column.key] = rows.reduce((sum, row) => {
        const value = row[column.key];
        return sum + (typeof value === "number" ? value : 0);
      }, 0);
    } else totals[column.key] = null;
  });
  return totals;
}

/** Writes a report in one format (CSV, Excel, PDF). */
export interface IReportRenderer {
  readonly format: ReportFormat;
  readonly contentType: string;
  readonly extension: string;
  render(document: ReportDocument): Promise<Uint8Array>;
}

/** Pesos from centavos for a file: "1234.50" (no symbol, so spreadsheets keep a number). */
export function plainPesos(centavos: number): string {
  const sign = centavos < 0 ? "-" : "";
  const abs = Math.abs(Math.round(centavos));
  return `${sign}${String(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, "0")}`;
}

/** A cell as text for files that hold text only (PDF): pesos with ₱ and two decimals, etc. */
export function cellText(column: ReportColumn, value: string | number | null): string {
  if (value === null) return "";
  if (typeof value === "string") return value;
  switch (column.type) {
    case "pesos": {
      const text = plainPesos(value);
      const [whole = "0", cents = "00"] = text.replace("-", "").split(".");
      const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
      return `${value < 0 ? "-" : ""}₱${grouped}.${cents}`;
    }
    case "percent":
      return `${value.toFixed(1)}%`;
    case "minutes":
    case "decimal":
      return value.toFixed(1);
    case "rating":
      return value.toFixed(2);
    case "count":
      return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    case "text":
    case "day":
      return String(value);
  }
}
