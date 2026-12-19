import { strToU8, zipSync } from "fflate";
import type {
  IReportRenderer,
  ReportColumn,
  ReportDocument,
  ReportRow,
} from "@klikgo/core";

/*
 * Reports as an Excel workbook (.xlsx) written by hand: one sheet, inline strings, a handful of
 * number formats. A full spreadsheet library would be far bigger than the six fixed tables we
 * write, and text cells written as inline strings can never run as formulas.
 */

/** Style ids in styles.xml, in the order cellXfs lists them. */
const STYLE = {
  text: 0,
  title: 1,
  header: 2,
  pesos: 3,
  percent: 4,
  oneDecimal: 5,
  twoDecimals: 6,
  count: 7,
  totalText: 8,
  totalPesos: 9,
  totalCount: 10,
  subtitle: 11,
} as const;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;₱&quot;#,##0.00"/></numFmts>
<fonts count="4">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="14"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font>
<font><sz val="10"/><color rgb="FF555555"/><name val="Calibri"/></font>
</fonts>
<fills count="3">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEFF3FA"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top style="thin"><color rgb="FF999999"/></top><bottom/><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="12">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>
<xf numFmtId="164" fontId="2" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="3" fontId="2" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/*
 * Built-in formats 0.0% and 0.0 have no ids, so percent and one-decimal cells are rounded before
 * they are written and shown with the General format. That keeps styles.xml to one custom format.
 */

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

/** XML text: escaped, with the control characters XML 1.0 forbids removed. */
export function xmlText(value: string): string {
  return (
    value
      // eslint-disable-next-line no-control-regex -- removing exactly the characters XML forbids
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  );
}

/** Spreadsheet column letters: 0 → A, 25 → Z, 26 → AA. */
export function columnLetter(index: number): string {
  let n = index + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function stringCell(ref: string, text: string, style: number): string {
  return `<c r="${ref}" t="inlineStr" s="${String(style)}"><is><t xml:space="preserve">${xmlText(text)}</t></is></c>`;
}

function numberCell(ref: string, value: number, style: number): string {
  return `<c r="${ref}" s="${String(style)}"><v>${String(value)}</v></c>`;
}

function valueCell(
  ref: string,
  column: ReportColumn,
  value: string | number | null,
  total: boolean,
): string {
  if (value === null) return "";
  if (typeof value === "string") return stringCell(ref, value, total ? STYLE.totalText : STYLE.text);
  switch (column.type) {
    case "pesos":
      return numberCell(ref, Math.round(value) / 100, total ? STYLE.totalPesos : STYLE.pesos);
    case "count":
      return numberCell(ref, Math.round(value), total ? STYLE.totalCount : STYLE.count);
    case "percent":
      return numberCell(ref, Number(value.toFixed(1)), STYLE.percent);
    case "minutes":
    case "decimal":
      return numberCell(ref, Number(value.toFixed(1)), STYLE.oneDecimal);
    case "rating":
      return numberCell(ref, Number(value.toFixed(2)), STYLE.twoDecimals);
    case "text":
    case "day":
      return stringCell(ref, String(value), STYLE.text);
  }
}

function headerLabel(column: ReportColumn): string {
  return column.type === "percent" ? `${column.label} (%)` : column.label;
}

function row(index: number, cells: readonly string[]): string {
  return `<row r="${String(index)}">${cells.join("")}</row>`;
}

function sheetXml(document: ReportDocument): string {
  const { columns } = document;
  const lines: string[] = [
    row(1, [stringCell("A1", document.title, STYLE.title)]),
    row(2, [stringCell("A2", document.subtitle, STYLE.subtitle)]),
  ];
  const headerRow = 4;
  lines.push(
    row(
      headerRow,
      columns.map((column, i) =>
        stringCell(`${columnLetter(i)}${String(headerRow)}`, headerLabel(column), STYLE.header),
      ),
    ),
  );
  const body: { values: ReportRow; total: boolean }[] = [
    ...document.rows.map((values) => ({ values, total: false })),
    ...(document.totals ? [{ values: document.totals, total: true }] : []),
  ];
  body.forEach(({ values, total }, i) => {
    const r = headerRow + 1 + i;
    lines.push(
      row(
        r,
        columns.map((column, c) =>
          valueCell(`${columnLetter(c)}${String(r)}`, column, values[column.key] ?? null, total),
        ),
      ),
    );
  });
  const widths = columns
    .map((column, i) => {
      const longest = Math.max(
        headerLabel(column).length,
        ...document.rows.map((values) => String(values[column.key] ?? "").length),
      );
      const width = Math.min(48, Math.max(10, longest + 3));
      return `<col min="${String(i + 1)}" max="${String(i + 1)}" width="${String(width)}" customWidth="1"/>`;
    })
    .join("");
  const lastRef = `${columnLetter(Math.max(0, columns.length - 1))}${String(headerRow + body.length)}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:${lastRef}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${String(headerRow)}" topLeftCell="A${String(headerRow + 1)}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${widths}</cols>
<sheetData>${lines.join("")}</sheetData>
</worksheet>`;
}

/** Sheet names: at most 31 characters and none of : \ / ? * [ ]. */
export function sheetName(title: string): string {
  const cleaned = title.replace(/[:\\/?*[\]]/g, " ").trim();
  return (cleaned || "Report").slice(0, 31);
}

/** Reports as an Excel workbook: a title, the period line, then the table with totals. */
export class XlsxReportRenderer implements IReportRenderer {
  readonly format = "xlsx" as const;
  readonly contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  readonly extension = "xlsx";

  constructor(private readonly now: () => Date = () => new Date()) {}

  render(document: ReportDocument): Promise<Uint8Array> {
    const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${xmlText(sheetName(document.title))}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;
    const created = this.now().toISOString().replace(/\.\d{3}Z$/, "Z");
    const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${xmlText(document.title)}</dc:title>
<dc:creator>KlikGo</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created>
</cp:coreProperties>`;
    const zip = zipSync(
      {
        "[Content_Types].xml": strToU8(CONTENT_TYPES),
        "_rels/.rels": strToU8(ROOT_RELS),
        "docProps/core.xml": strToU8(core),
        "xl/workbook.xml": strToU8(workbook),
        "xl/_rels/workbook.xml.rels": strToU8(WORKBOOK_RELS),
        "xl/styles.xml": strToU8(STYLES_XML),
        "xl/worksheets/sheet1.xml": strToU8(sheetXml(document)),
      },
      { level: 6, mtime: new Date("2026-01-01T00:00:00Z") },
    );
    return Promise.resolve(zip);
  }
}
