import type { MonthlyStatement, TransactionRecord } from "@klikgo/core";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { PdfStatementRenderer } from "./pdf-statement-renderer";
import { pdfText } from "./pdf-text";

function line(id: string, extra: Partial<TransactionRecord> = {}): TransactionRecord {
  return {
    id,
    kind: "payment",
    orderId: `order-${id}`,
    orderCode: `KG-${id}`,
    storeName: "Kape't Tinapay",
    method: "gcash",
    amountCentavos: 123_450,
    tipCentavos: 0,
    state: "done",
    at: new Date("2026-12-10T03:00:00Z"),
    ...extra,
  };
}

function statement(lines: readonly TransactionRecord[]): MonthlyStatement {
  return {
    month: "2026-12",
    periodStart: new Date("2026-11-30T16:00:00Z"),
    periodEnd: new Date("2026-12-31T16:00:00Z"),
    lines,
    totals: {
      month: "2026-12",
      spentCentavos: 123_450,
      refundedCentavos: 5_000,
      savedCentavos: 4_000,
      tipsCentavos: 2_000,
      orders: 1,
    },
    netCentavos: 118_450,
    generatedAt: new Date("2026-12-16T12:00:00Z"),
  };
}

describe("PdfStatementRenderer", () => {
  it("writes an A4 portrait PDF titled with the Manila month", async () => {
    const bytes = await new PdfStatementRenderer().render(statement([line("1")]));
    expect(Buffer.from(bytes.slice(0, 5)).toString("latin1")).toBe("%PDF-");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe("KlikGo statement, December 2026");
    expect(pdf.getPageCount()).toBe(1);
    const page = pdf.getPage(0);
    expect(page.getHeight()).toBeGreaterThan(page.getWidth());
  });

  it("prints the month's totals and every line, ₱ written as PHP", async () => {
    const text = pdfText(
      await new PdfStatementRenderer().render(
        statement([
          line("1", { tipCentavos: 2_000 }),
          line("2", { kind: "refund", amountCentavos: 5_000, method: null }),
          line("3", { kind: "reward", amountCentavos: 4_000, storeName: null, method: "cod" }),
          line("4", { state: "failed" }),
        ]),
      ),
    );
    expect(text).toContain("December 2026");
    expect(text).toContain("Dec 1, 2026 to Dec 31, 2026, Manila time");
    expect(text).toContain("Paid (1 order, tips included)");
    expect(text).toContain("PHP 1,234.50");
    expect(text).toContain("PHP 1,184.50");
    expect(text).toContain("+PHP 50.00");
    expect(text).toContain("+PHP 40.00");
    expect(text).toContain("Pabili errand");
    expect(text).toContain("Reward savings");
    expect(text).toContain("Failed");
    expect(text).toContain("Kape't Tinapay");
    expect(text).toContain("KG-4");
    expect(text).not.toContain("₱");
  });

  it("says so when the month is quiet, and carries long months onto more pages", async () => {
    const quiet = await new PdfStatementRenderer().render(statement([]));
    expect(pdfText(quiet)).toContain("No transactions this month.");

    const busy = await new PdfStatementRenderer().render(
      statement(Array.from({ length: 90 }, (_, i) => line(String(i)))),
    );
    const pdf = await PDFDocument.load(busy);
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    const text = pdfText(busy);
    expect(text).toContain(`Page 1 of ${String(pdf.getPageCount())}`);
    expect(text).toContain("KG-89");
  });
});
