import { cellText, type IReportRenderer, type ReportColumn, type ReportDocument } from "@klikgo/core";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

/*
 * Reports as a printable PDF: A4 landscape, a title and period line, then the table with its
 * header repeated on every page and "Page n of m" at the foot. pdf-lib's built-in Helvetica
 * keeps the file small, but it only knows the Windows-1252 characters, so ₱ is written "PHP"
 * and anything else it cannot draw becomes "?" rather than failing the report.
 */

const PAGE = { width: 841.89, height: 595.28 } as const;
const MARGIN = 36;
const ROW_HEIGHT = 15;
const FONT_SIZE = 8;
const HEADER_SIZE = 8;
const CELL_PAD = 4;
const INK = rgb(0.11, 0.13, 0.17);
const MUTED = rgb(0.38, 0.4, 0.45);
const HEADER_FILL = rgb(0.93, 0.95, 0.98);
const RULE = rgb(0.75, 0.77, 0.8);

const NUMERIC: ReadonlySet<ReportColumn["type"]> = new Set([
  "count",
  "pesos",
  "percent",
  "minutes",
  "rating",
  "decimal",
]);

/** Text the standard font can draw: ₱ as "PHP ", other unknown characters as "?". */
export function drawable(text: string, supported: ReadonlySet<number>): string {
  let out = "";
  for (const char of text.replace(/₱/g, "PHP ")) {
    const code = char.codePointAt(0) ?? 63;
    out += code === 10 || code === 9 ? " " : supported.has(code) ? char : "?";
  }
  return out;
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

interface Layout {
  readonly widths: readonly number[];
  readonly lefts: readonly number[];
}

/** Column widths from their content, shrunk together to fit the page. */
function layout(cells: readonly (readonly string[])[], headers: readonly string[], font: PDFFont, bold: PDFFont): Layout {
  const natural = headers.map((header, c) => {
    const content = Math.max(0, ...cells.map((row) => font.widthOfTextAtSize(row[c] ?? "", FONT_SIZE)));
    return Math.min(180, Math.max(bold.widthOfTextAtSize(header, HEADER_SIZE), content) + CELL_PAD * 2);
  });
  const available = PAGE.width - MARGIN * 2;
  const total = natural.reduce((sum, w) => sum + w, 0);
  const scale = total > available ? available / total : 1;
  const widths = natural.map((w) => w * scale);
  const lefts: number[] = [];
  widths.reduce((x, w) => {
    lefts.push(x);
    return x + w;
  }, MARGIN);
  return { widths, lefts };
}

/** Reports as a PDF for printing or sending on. */
export class PdfReportRenderer implements IReportRenderer {
  readonly format = "pdf" as const;
  readonly contentType = "application/pdf";
  readonly extension = "pdf";

  constructor(private readonly now: () => Date = () => new Date()) {}

  async render(document: ReportDocument): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    pdf.setTitle(document.title.replace(/₱/g, "PHP "));
    pdf.setAuthor("KlikGo");
    pdf.setCreator("KlikGo");
    pdf.setProducer("KlikGo");
    pdf.setCreationDate(this.now());
    pdf.setModificationDate(this.now());
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const supported = new Set(font.getCharacterSet());
    const text = (value: string): string => drawable(value, supported);

    const { columns } = document;
    const headers = columns.map((column) => text(column.label));
    const body = document.rows.map((row) =>
      columns.map((column) => text(cellText(column, row[column.key] ?? null))),
    );
    const totals = document.totals
      ? columns.map((column) => text(cellText(column, document.totals?.[column.key] ?? null)))
      : null;
    const { widths, lefts } = layout([...body, ...(totals ? [totals] : [])], headers, font, bold);

    const drawRow = (
      page: PDFPage,
      y: number,
      cells: readonly string[],
      face: PDFFont,
      size: number,
    ): void => {
      cells.forEach((cell, c) => {
        const width = (widths[c] ?? 0) - CELL_PAD * 2;
        const shown = fit(cell, face, size, width);
        const column = columns[c];
        const right = column !== undefined && NUMERIC.has(column.type);
        const x = right
          ? (lefts[c] ?? 0) + (widths[c] ?? 0) - CELL_PAD - face.widthOfTextAtSize(shown, size)
          : (lefts[c] ?? 0) + CELL_PAD;
        page.drawText(shown, { x, y: y + 4, size, font: face, color: INK });
      });
    };

    const tableWidth = widths.reduce((sum, w) => sum + w, 0);
    const startPage = (first: boolean): { page: PDFPage; y: number } => {
      const page = pdf.addPage([PAGE.width, PAGE.height]);
      let y = PAGE.height - MARGIN;
      if (first) {
        y -= 16;
        page.drawText(fit(text(document.title), bold, 16, PAGE.width - MARGIN * 2), {
          x: MARGIN,
          y,
          size: 16,
          font: bold,
          color: INK,
        });
        y -= 16;
        page.drawText(fit(text(document.subtitle), font, 9, PAGE.width - MARGIN * 2), {
          x: MARGIN,
          y,
          size: 9,
          font,
          color: MUTED,
        });
        y -= 12;
      }
      y -= ROW_HEIGHT;
      page.drawRectangle({ x: MARGIN, y, width: tableWidth, height: ROW_HEIGHT, color: HEADER_FILL });
      drawRow(page, y, headers, bold, HEADER_SIZE);
      return { page, y };
    };

    let { page, y } = startPage(true);
    const bottom = MARGIN + 18;
    if (body.length === 0) {
      y -= ROW_HEIGHT;
      page.drawText("No activity in this period.", {
        x: MARGIN + CELL_PAD,
        y: y + 4,
        size: FONT_SIZE,
        font,
        color: MUTED,
      });
    }
    for (const cells of body) {
      if (y - ROW_HEIGHT < bottom) ({ page, y } = startPage(false));
      y -= ROW_HEIGHT;
      drawRow(page, y, cells, font, FONT_SIZE);
    }
    if (totals && body.length > 0) {
      if (y - ROW_HEIGHT < bottom) ({ page, y } = startPage(false));
      page.drawLine({
        start: { x: MARGIN, y },
        end: { x: MARGIN + tableWidth, y },
        thickness: 0.75,
        color: RULE,
      });
      y -= ROW_HEIGHT;
      drawRow(page, y, totals, bold, FONT_SIZE);
    }

    const pages = pdf.getPages();
    pages.forEach((p, i) => {
      const label = `Page ${String(i + 1)} of ${String(pages.length)}`;
      p.drawText(label, {
        x: PAGE.width - MARGIN - font.widthOfTextAtSize(label, 8),
        y: MARGIN - 8,
        size: 8,
        font,
        color: MUTED,
      });
      p.drawText("KlikGo", { x: MARGIN, y: MARGIN - 8, size: 8, font: bold, color: MUTED });
    });
    return pdf.save();
  }
}
