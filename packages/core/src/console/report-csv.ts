import { toCsv, type CsvCell } from "../shared/csv";
import type { IReportRenderer, ReportColumn, ReportDocument } from "./report-definitions";

/** One value as a spreadsheet cell: pesos stay numbers, decimals keep one or two places. */
function cell(column: ReportColumn, value: string | number | null): CsvCell {
  if (value === null) return null;
  if (typeof value === "string") return value;
  switch (column.type) {
    case "pesos":
      return { centavos: Math.round(value) };
    case "percent":
    case "minutes":
    case "decimal":
      return Number(value.toFixed(1));
    case "rating":
      return Number(value.toFixed(2));
    case "count":
      return Math.round(value);
    case "text":
    case "day":
      return String(value);
  }
}

/**
 * Reports as CSV: one header line, then the rows and the totals line. Built on toCsv, so ₱ and ñ
 * survive (UTF-8 with a byte-order mark) and text can never run as a formula.
 */
export class CsvReportRenderer implements IReportRenderer {
  readonly format = "csv" as const;
  readonly contentType = "text/csv";
  readonly extension = "csv";

  render(document: ReportDocument): Promise<Uint8Array> {
    const rows = [...document.rows, ...(document.totals ? [document.totals] : [])].map((row) =>
      document.columns.map((column) => cell(column, row[column.key] ?? null)),
    );
    const text = toCsv(
      document.columns.map((column) => column.label),
      rows,
    );
    return Promise.resolve(new TextEncoder().encode(text));
  }
}
