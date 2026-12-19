import { REPORT_KINDS } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { CsvReportRenderer } from "./report-csv";
import {
  cellText,
  plainPesos,
  REPORT_DEFINITIONS,
  reportTotals,
  type ReportColumn,
} from "./report-definitions";

const column = (type: ReportColumn["type"]): ReportColumn => ({ key: "v", label: "V", type });

describe("report definitions", () => {
  it("defines every report kind with unique column keys", () => {
    for (const kind of REPORT_KINDS) {
      const definition = REPORT_DEFINITIONS[kind];
      expect(definition.kind).toBe(kind);
      const keys = definition.columns.map((c) => c.key);
      expect(new Set(keys).size, kind).toBe(keys.length);
    }
  });

  it("totals the counts and pesos marked for it, and says Total in the first column", () => {
    const { columns } = REPORT_DEFINITIONS.promo_performance;
    const totals = reportTotals(columns, [
      {
        code: "A",
        area: "Makati",
        redemptions: 3,
        discount: 15_000,
        orderValue: 90_000,
        averageOrder: 30_000,
      },
      {
        code: "B",
        area: null,
        redemptions: 1,
        discount: 5_000,
        orderValue: null,
        averageOrder: null,
      },
    ]);
    expect(totals).toEqual({
      code: "Total",
      area: null,
      redemptions: 4,
      discount: 20_000,
      orderValue: 90_000,
      averageOrder: null,
    });
  });

  it("has no totals line when no column totals", () => {
    expect(reportTotals([column("text")], [{ v: "x" }])).toBeNull();
  });
});

describe("report cells as text (PDF)", () => {
  it("writes pesos with the sign, ₱, thousands and two decimals", () => {
    expect(cellText(column("pesos"), 123_456_789)).toBe("₱1,234,567.89");
    expect(cellText(column("pesos"), -1_050)).toBe("-₱10.50");
    expect(plainPesos(5)).toBe("0.05");
  });

  it("writes the other types", () => {
    expect(cellText(column("percent"), 16.25)).toBe("16.3%");
    expect(cellText(column("minutes"), 12.04)).toBe("12.0");
    expect(cellText(column("decimal"), 3)).toBe("3.0");
    expect(cellText(column("rating"), 4.5)).toBe("4.50");
    expect(cellText(column("count"), 12345)).toBe("12,345");
    expect(cellText(column("day"), "2026-12-15")).toBe("2026-12-15");
    expect(cellText(column("text"), 7)).toBe("7");
    expect(cellText(column("pesos"), null)).toBe("");
    expect(cellText(column("count"), "n/a")).toBe("n/a");
  });
});

describe("CSV reports", () => {
  it("writes the header, rows and totals, keeping numbers bare and text safe", async () => {
    const renderer = new CsvReportRenderer();
    const columns: ReportColumn[] = [
      { key: "name", label: "Store", type: "text" },
      { key: "day", label: "Day", type: "day" },
      { key: "orders", label: "Orders", type: "count", total: true },
      { key: "gross", label: "Gross", type: "pesos", total: true },
      { key: "rate", label: "Rate", type: "percent" },
      { key: "prep", label: "Prep", type: "minutes" },
      { key: "per", label: "Per rider", type: "decimal" },
      { key: "stars", label: "Rating", type: "rating" },
    ];
    const rows = [
      {
        name: "=Lola's",
        day: "2026-12-15",
        orders: 2.4,
        gross: 1_050,
        rate: 12.345,
        prep: 9.96,
        per: 1.25,
        stars: 4.567,
      },
      {
        name: "Kusina",
        day: null,
        orders: 1,
        gross: 50,
        rate: null,
        prep: null,
        per: null,
        stars: null,
      },
    ];
    const bytes = await renderer.render({
      title: "t",
      subtitle: "s",
      columns,
      rows,
      totals: reportTotals(columns, rows),
    });
    const lines = new TextDecoder()
      .decode(bytes)
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n");
    expect(lines).toEqual([
      '"Store","Day","Orders","Gross","Rate","Prep","Per rider","Rating"',
      `"'=Lola's","2026-12-15",2,10.50,12.3,10,1.3,4.57`,
      '"Kusina",,1,0.50,,,,',
      '"Total",,3,11.00,,,,',
    ]);
    expect(renderer.contentType).toBe("text/csv");
  });

  it("writes no totals line when the report has none", async () => {
    const bytes = await new CsvReportRenderer().render({
      title: "t",
      subtitle: "s",
      columns: [{ key: "v", label: "V", type: "text" }],
      rows: [{ v: "x" }],
      totals: null,
    });
    expect(new TextDecoder().decode(bytes).trim().split("\r\n")).toHaveLength(2);
  });
});
