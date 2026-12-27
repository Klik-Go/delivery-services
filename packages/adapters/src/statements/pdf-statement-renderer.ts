import { formatPeso, type IStatementRenderer, type MonthlyStatement } from "@klikgo/core";
import type { PaymentMethod } from "@klikgo/types";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { drawable } from "../reports/pdf-report-renderer";

/*
 * The customer's monthly statement as an A4 portrait PDF: a heading with the Manila month, the
 * month's totals (the same numbers as Transactions), then every movement with its date, order,
 * store, type, payment method, status and amount, the table header repeated on each page and
 * "Page n of m" at the foot. Like the report PDFs it uses pdf-lib's built-in Helvetica, which
 * can't draw ₱, so amounts read "PHP 1,234.50". It carries no name, phone number or address.
 */

const PAGE = { width: 595.28, height: 841.89 } as const;
const MARGIN = 40;
const ROW_HEIGHT = 16;
const FONT_SIZE = 8.5;
const CELL_PAD = 4;
const INK = rgb(0.11, 0.13, 0.17);
const MUTED = rgb(0.38, 0.4, 0.45);
const HEADER_FILL = rgb(0.93, 0.95, 0.98);
const SUMMARY_FILL = rgb(0.97, 0.98, 0.99);
const RULE = rgb(0.75, 0.77, 0.8);
// KlikGo logo blue (docs/BRAND.md brand-600).
const BRAND = rgb(0.133, 0.545, 0.902);

const METHOD_LABEL: Readonly<Record<PaymentMethod, string>> = {
  gcash: "GCash",
  maya: "Maya",
  card: "Card",
  qrph: "QR Ph",
  cod: "Cash",
};
const KIND_LABEL = { payment: "Payment", refund: "Refund", reward: "Reward savings" } as const;
const STATE_LABEL = { done: "Completed", pending: "Pending", failed: "Failed" } as const;

interface Column {
  readonly label: string;
  readonly width: number;
  readonly right?: boolean;
}

const COLUMNS: readonly Column[] = [
  { label: "Date", width: 78 },
  { label: "Order", width: 66 },
  { label: "Store", width: 118 },
  { label: "Type", width: 72 },
  { label: "Paid with", width: 50 },
  { label: "Status", width: 56 },
  { label: "Amount", width: 75.28, right: true },
];

const MANILA = "Asia/Manila";

function monthTitle(start: Date): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: MANILA,
  }).format(start);
}

function dayLabel(instant: Date): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: MANILA,
  }).format(instant);
}

function lineDate(instant: Date): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: MANILA,
  }).format(instant);
}

function madeLabel(instant: Date): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: MANILA,
  }).format(instant);
}

/** Cuts text to fit a width, ending with "...". */
function fit(text: string, font: PDFFont, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let cut = text;
  while (cut.length > 0 && font.widthOfTextAtSize(`${cut}...`, size) > width) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

/** The statement as a PDF the customer can keep or print. */
export class PdfStatementRenderer implements IStatementRenderer {
  readonly contentType = "application/pdf";

  async render(statement: MonthlyStatement): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    const title = `KlikGo statement, ${monthTitle(statement.periodStart)}`;
    pdf.setTitle(title);
    pdf.setAuthor("KlikGo");
    pdf.setCreator("KlikGo");
    pdf.setProducer("KlikGo");
    pdf.setCreationDate(statement.generatedAt);
    pdf.setModificationDate(statement.generatedAt);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const supported = new Set(font.getCharacterSet());
    const text = (value: string): string => drawable(value, supported);
    const pesos = (centavos: number): string => text(formatPeso(centavos));

    const write = (
      page: PDFPage,
      value: string,
      x: number,
      y: number,
      options: {
        size?: number;
        face?: PDFFont;
        color?: ReturnType<typeof rgb>;
        right?: boolean;
      } = {},
    ): void => {
      const size = options.size ?? FONT_SIZE;
      const face = options.face ?? font;
      const shown = text(value);
      page.drawText(shown, {
        x: options.right ? x - face.widthOfTextAtSize(shown, size) : x,
        y,
        size,
        font: face,
        color: options.color ?? INK,
      });
    };

    const lefts: number[] = [];
    COLUMNS.reduce((x, column) => {
      lefts.push(x);
      return x + column.width;
    }, MARGIN);
    const tableWidth = PAGE.width - MARGIN * 2;

    const drawRow = (page: PDFPage, y: number, cells: readonly string[], face: PDFFont): void => {
      cells.forEach((cell, c) => {
        const column = COLUMNS[c];
        const left = lefts[c];
        if (!column || left === undefined) return;
        const shown = fit(text(cell), face, FONT_SIZE, column.width - CELL_PAD * 2);
        const x = column.right
          ? left + column.width - CELL_PAD - face.widthOfTextAtSize(shown, FONT_SIZE)
          : left + CELL_PAD;
        page.drawText(shown, { x, y: y + 5, size: FONT_SIZE, font: face, color: INK });
      });
    };

    const tableHeader = (page: PDFPage, top: number): number => {
      const y = top - ROW_HEIGHT;
      page.drawRectangle({
        x: MARGIN,
        y,
        width: tableWidth,
        height: ROW_HEIGHT,
        color: HEADER_FILL,
      });
      drawRow(
        page,
        y,
        COLUMNS.map((column) => column.label),
        bold,
      );
      return y;
    };

    // First page: heading and the month's totals.
    let page = pdf.addPage([PAGE.width, PAGE.height]);
    let y = PAGE.height - MARGIN - 18;
    write(page, "KlikGo", MARGIN, y, { size: 20, face: bold, color: BRAND });
    write(page, "Monthly statement", PAGE.width - MARGIN, y + 4, {
      size: 11,
      face: bold,
      right: true,
    });
    y -= 26;
    write(page, monthTitle(statement.periodStart), MARGIN, y, { size: 15, face: bold });
    y -= 15;
    const lastDay = new Date(statement.periodEnd.getTime() - 1);
    write(
      page,
      `${dayLabel(statement.periodStart)} to ${dayLabel(lastDay)}, Manila time · Made ${madeLabel(statement.generatedAt)}`,
      MARGIN,
      y,
      { size: 9, color: MUTED },
    );

    const { totals } = statement;
    const summary: readonly (readonly [string, string])[] = [
      [
        `Paid (${String(totals.orders)} ${totals.orders === 1 ? "order" : "orders"}, tips included)`,
        pesos(totals.spentCentavos),
      ],
      ["Rider tips", pesos(totals.tipsCentavos)],
      ["Refunded to you", pesos(totals.refundedCentavos)],
      ["Saved with rewards and promos", pesos(totals.savedCentavos)],
      ["Net paid (paid minus refunds)", pesos(statement.netCentavos)],
    ];
    const boxHeight = summary.length * 17 + 14;
    y -= 18 + boxHeight;
    page.drawRectangle({
      x: MARGIN,
      y,
      width: tableWidth,
      height: boxHeight,
      color: SUMMARY_FILL,
      borderColor: RULE,
      borderWidth: 0.75,
    });
    summary.forEach(([label, value], index) => {
      const rowY = y + boxHeight - 21 - index * 17;
      const last = index === summary.length - 1;
      const face = last ? bold : font;
      write(page, label, MARGIN + 12, rowY, { size: 10, face });
      write(page, value, PAGE.width - MARGIN - 12, rowY, { size: 10, face, right: true });
    });
    y -= 18;
    write(
      page,
      "Totals count completed movements only, the same as Transactions in the app. Pending and failed ones are listed below for reference.",
      MARGIN,
      y,
      { size: 7.5, color: MUTED },
    );
    y -= 22;
    write(page, "Transactions", MARGIN, y, { size: 11, face: bold });
    y -= 6;
    y = tableHeader(page, y);

    const bottom = MARGIN + 24;
    if (statement.lines.length === 0) {
      y -= ROW_HEIGHT;
      write(page, "No transactions this month.", MARGIN + CELL_PAD, y + 5, { color: MUTED });
    }
    for (const line of statement.lines) {
      if (y - ROW_HEIGHT < bottom) {
        page = pdf.addPage([PAGE.width, PAGE.height]);
        y = tableHeader(page, PAGE.height - MARGIN);
      }
      y -= ROW_HEIGHT;
      const incoming = line.kind !== "payment";
      drawRow(
        page,
        y,
        [
          lineDate(line.at),
          line.orderCode,
          line.storeName ?? "Pabili errand",
          KIND_LABEL[line.kind],
          line.method ? METHOD_LABEL[line.method] : "",
          STATE_LABEL[line.state],
          `${incoming ? "+" : ""}${formatPeso(line.amountCentavos)}`,
        ],
        font,
      );
      page.drawLine({
        start: { x: MARGIN, y },
        end: { x: MARGIN + tableWidth, y },
        thickness: 0.25,
        color: RULE,
      });
    }

    const pages = pdf.getPages();
    pages.forEach((p, i) => {
      const label = `Page ${String(i + 1)} of ${String(pages.length)}`;
      write(p, label, PAGE.width - MARGIN, MARGIN - 10, { size: 8, color: MUTED, right: true });
      write(p, `KlikGo statement · ${statement.month}`, MARGIN, MARGIN - 10, {
        size: 8,
        face: bold,
        color: MUTED,
      });
    });
    return pdf.save();
  }
}
