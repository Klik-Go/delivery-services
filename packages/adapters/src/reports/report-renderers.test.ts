import { REPORT_DEFINITIONS, reportTotals, type ReportDocument } from "@klikgo/core";
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { drawable, PdfReportRenderer } from "./pdf-report-renderer";
import { columnLetter, sheetName, xmlText, XlsxReportRenderer } from "./xlsx-report-renderer";

const NOW = new Date("2026-12-16T07:00:00.000Z");

function salesDocument(rows: number): ReportDocument {
  const { columns } = REPORT_DEFINITIONS.sales_summary;
  const body = Array.from({ length: rows }, (_, i) => ({
    day: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`,
    orders: 10 + i,
    gross: 123_456 + i,
    deliveryFees: 4_900,
    discounts: 0,
    commission: 15_000,
    refunds: i === 0 ? 2_500 : 0,
    takeRate: 12.345,
  }));
  return {
    title: "Sales summary",
    subtitle: "Dec 9 – 15, 2026 · Sta. Niño & Poblacion · Made Dec 16, 2026, 3:00 PM",
    columns,
    rows: body,
    totals: reportTotals(columns, body),
  };
}

describe("XlsxReportRenderer", () => {
  it("writes a workbook with the title, period line, header, rows and a totals line", async () => {
    const bytes = await new XlsxReportRenderer(() => NOW).render(salesDocument(2));
    const files = unzipSync(bytes);
    expect(Object.keys(files).sort()).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "docProps/core.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
    ]);
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"] ?? new Uint8Array());
    expect(sheet).toContain(">Sales summary<");
    expect(sheet).toContain("Sta. Niño &amp; Poblacion");
    expect(sheet).toContain(">Take rate (%)<");
    // Pesos are numbers in pesos with the ₱ format; counts are whole numbers.
    expect(sheet).toContain('<c r="C5" s="3"><v>1234.56</v></c>');
    expect(sheet).toContain('<c r="B5" s="7"><v>10</v></c>');
    expect(sheet).toContain('<c r="H5" s="4"><v>12.3</v></c>');
    expect(sheet).toContain('<c r="A7" t="inlineStr" s="8"><is><t xml:space="preserve">Total</t>');
    expect(sheet).toContain('<c r="B7" s="10"><v>21</v></c>');
    expect(sheet).toContain('<dimension ref="A1:H7"/>');
    expect(strFromU8(files["xl/styles.xml"] ?? new Uint8Array())).toContain("₱");
    expect(strFromU8(files["docProps/core.xml"] ?? new Uint8Array())).toContain(
      "2026-12-16T07:00:00Z",
    );
  });

  it("never writes text as a formula and drops characters XML forbids", async () => {
    const { columns } = REPORT_DEFINITIONS.promo_performance;
    const rows = [{ code: "=HYPERLINK(\"x\")\u0007", area: null, redemptions: 1, discount: 100, orderValue: 0, averageOrder: null }];
    const bytes = await new XlsxReportRenderer().render({
      title: "Promo: performance [Dec]",
      subtitle: "",
      columns,
      rows,
      totals: null,
    });
    const files = unzipSync(bytes);
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"] ?? new Uint8Array());
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain("=HYPERLINK(&quot;x&quot;)</t>");
    expect(strFromU8(files["xl/workbook.xml"] ?? new Uint8Array())).toContain(
      'name="Promo  performance  Dec"',
    );
  });

  it("names columns and sheets the way Excel expects", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnLetter)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
    expect(sheetName("A".repeat(40))).toHaveLength(31);
    expect(sheetName("///")).toBe("Report");
    expect(xmlText('a<b>&"c"')).toBe("a&lt;b&gt;&amp;&quot;c&quot;");
  });
});

describe("PdfReportRenderer", () => {
  it("writes a titled A4 landscape PDF", async () => {
    const bytes = await new PdfReportRenderer(() => NOW).render(salesDocument(3));
    expect(strFromU8(bytes.slice(0, 5))).toBe("%PDF-");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe("Sales summary");
    expect(pdf.getPageCount()).toBe(1);
    const page = pdf.getPage(0);
    expect(page.getWidth()).toBeGreaterThan(page.getHeight());
  });

  it("carries long reports onto more pages and handles an empty period", async () => {
    const long = await PDFDocument.load(
      await new PdfReportRenderer(() => NOW).render(salesDocument(80)),
    );
    expect(long.getPageCount()).toBeGreaterThan(2);
    const empty = await PDFDocument.load(
      await new PdfReportRenderer(() => NOW).render({ ...salesDocument(0), totals: null }),
    );
    expect(empty.getPageCount()).toBe(1);
  });

  it("writes ₱ as PHP and replaces characters the built-in font cannot draw", () => {
    const supported = new Set([..."PH ₱1,234.50ñ?"].map((c) => c.codePointAt(0) ?? 0));
    expect(drawable("₱1,234.50", supported)).toBe("PHP 1,234.50");
    expect(drawable("Niño 你\n", supported)).toBe("??ñ? ? ");
  });
});
