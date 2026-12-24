import type { Borders, Row, Worksheet } from "exceljs";
import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";

import { categoryKinds, type CategoryKind } from "@/components/categories/category-kinds";
import type { ReportFormat } from "@/components/report/report-query";
import { formatMonthShort, formatMonthYear, formatRange, isFullMonth } from "@/lib/date-range";
import type { ConsolidatedReport } from "@/server/consolidated-report";
import type { filterCategories } from "@/server/report";
import {
  isoToUtcDate,
  loadPdfmake,
  pdfBase,
  pdfRupiah,
  type ExportOptions,
} from "@/server/report-export";

/**
 * The DKM's monthly report form ("contoh laporan.pdf"): every ledger's transactions with a
 * running balance, then the cash position per category and ledger with room for signatures.
 */

type ExportStamp = Omit<ExportOptions, "running">;
type ReportCategory = Awaited<ReturnType<typeof filterCategories>>[number];

const transactionsTitle = "LAPORAN PENERIMAAN & PENGELUARAN";
const positionTitle = "LAPORAN KEUANGAN & POSISI KAS";
const transactionColumns = ["NO", "TANGGAL", "KD", "KETERANGAN", "DEBET", "KREDIT", "SALDO"];
/** City on the signature line; the date is written by hand. */
const signaturePlace = "Cimahi, ....................";
const signatureLine = "____________________";

const headerFill = "9DC3E6";
const headerInk = "002060";
const gridColor = "D9D9D9";

/** 4 → "IV", for the numbered ledger totals. */
function roman(value: number) {
  const numerals = [
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ] as const;
  let rest = value;
  let result = "";
  for (const [size, numeral] of numerals) {
    while (rest >= size) {
      result += numeral;
      rest -= size;
    }
  }
  return result;
}

/**
 * The form's short KD per category id: "A3" is income line 3, "B2" expense line 2, taken from
 * the app's own codes (PM-003, PK-002). Any other code is printed as it is.
 */
function shortCodes(categories: readonly ReportCategory[]) {
  const letters = { income: "A", expense: "B" } as const;
  const written = new Set(categories.map((row) => row.code));
  return new Map(
    categories.map((row) => {
      const number = new RegExp(`^${categoryKinds[row.kind].codePrefix}-0*(\\d+)$`).exec(row.code);
      const short = number ? `${letters[row.kind]}${number[1]}` : row.code;
      return [row.id, written.has(short) ? row.code : short];
    }),
  );
}

/** Everything both formats print, so the spreadsheet and the PDF always match. */
function describe(report: ConsolidatedReport, categories: readonly ReportCategory[]) {
  const { range, ledgers, total } = report;
  const codes = shortCodes(categories);
  const month = isFullMonth(range) ? formatMonthYear(range.from).toUpperCase() : null;
  const name = report.mosqueName.replace(/^(masjid|dkm)\s+/i, "");

  /** Active categories keep their line without movement, so numbering is stable over months. */
  const section = (kind: CategoryKind, heading: string, totalLabel: string) => {
    const moved = new Map(report[kind].map((row) => [row.id, row]));
    return {
      heading,
      rows: categories
        .filter((row) => row.kind === kind && (!row.archived || moved.has(row.id)))
        .map((row) => {
          const code = codes.get(row.id) ?? row.code;
          const amounts = moved.get(row.id);
          return {
            code,
            number: /^[AB](\d+)$/.exec(code)?.[1] ?? code,
            name: row.name,
            values: [
              ...ledgers.map((ledger) => amounts?.amounts.get(ledger.id) ?? 0),
              amounts?.total ?? 0,
            ],
          };
        })
        .sort((a, b) => a.code.localeCompare(b.code, "id", { numeric: true })),
      totalLabel,
      totals: [...ledgers.map((ledger) => ledger[kind]), total[kind]],
    };
  };
  const positions = [...ledgers, total];

  return {
    organization: `DKM ${name}`,
    period: month ? `BULAN : ${month}` : `PERIODE : ${formatRange(range).toUpperCase()}`,
    ledgers: ledgers.map((ledger, index) => ({
      name: ledger.name.toUpperCase(),
      rows: [
        {
          date: range.from,
          code: "",
          label: "Saldo Awal",
          debit: 0,
          credit: 0,
          balance: ledger.opening,
        },
        ...ledger.transactions.map((row) => ({
          date: row.effectiveDate,
          code: codes.get(row.categoryId) ?? "",
          label: row.label,
          debit: row.kind === "income" ? row.amount : 0,
          credit: row.kind === "expense" ? row.amount : 0,
          balance: row.balance,
        })),
      ],
      totalLabel: `TOTAL ${roman(index + 1)} :`,
      debit: ledger.income,
      credit: ledger.expense,
    })),
    summary: [
      { label: "SALDO AWAL :", value: total.opening },
      { label: "TOTAL PENERIMAAN :", value: total.income },
      { label: "TOTAL PENGELUARAN :", value: total.expense },
    ],
    closing: { label: "SALDO AKHIR :", value: total.closing },
    position: {
      columns: [
        ...ledgers.map((ledger) => ledger.name.toUpperCase()),
        month ? month.split(" ")[0] : "JUMLAH",
      ],
      opening: { label: "SALDO AWAL :", values: positions.map((row) => row.opening) },
      sections: [
        section("income", "PENERIMAAN :", "Total Penerimaan :"),
        section("expense", "PENGELUARAN :", "Total Pengeluaran :"),
      ],
      net: {
        label: "Penerimaan - Pengeluaran :",
        values: positions.map((row) => row.income - row.expense),
      },
      closing: { label: "SALDO AKHIR :", values: positions.map((row) => row.closing) },
    },
    signatures: { left: `Ketua DKM ${name}`, right: "Bendahara," },
  };
}

type MonthlyForm = ReturnType<typeof describe>;

const amountFormat = '#,##0_);-#,##0_);"-"_)';

async function renderXlsx(form: MonthlyForm, stamp: ExportStamp) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = stamp.exportedBy;
  workbook.created = stamp.exportedAt;
  workbook.title = `${positionTitle} ${form.organization} ${form.period}`;

  const pageSetup = {
    paperSize: 9,
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  } as const;
  const ink = { argb: `FF${headerInk}` };
  const fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: `FF${headerFill}` },
  } as const;
  const gridLine = { style: "thin", color: { argb: `FF${gridColor}` } } as const;
  const grid = { top: gridLine, bottom: gridLine, left: gridLine, right: gridLine };
  const ruled: Partial<Borders> = { top: { style: "thin" }, bottom: { style: "thin" } };
  const doubleRuled: Partial<Borders> = { top: { style: "double" }, bottom: { style: "double" } };

  const styleCells = (
    row: Row,
    from: number,
    to: number,
    style: { border?: Partial<Borders>; filled?: boolean; bold?: boolean },
  ) => {
    for (let column = from; column <= to; column += 1) {
      const cell = row.getCell(column);
      if (style.border) cell.border = style.border;
      if (style.filled) {
        cell.fill = fill;
        cell.font = { color: ink, bold: style.bold };
      }
    }
  };
  const setAmount = (row: Row, column: number, value: number) => {
    const cell = row.getCell(column);
    cell.value = value;
    cell.numFmt = amountFormat;
    cell.alignment = { horizontal: "right" };
  };
  /** Keeps figures beside the first line when a long label wraps. */
  const alignTop = (row: Row) =>
    row.eachCell((cell) => {
      cell.alignment = { ...cell.alignment, vertical: "top" };
    });
  const newSheet = (name: string, widths: number[]): Worksheet => {
    const sheet = workbook.addWorksheet(name, { pageSetup, views: [{ showGridLines: false }] });
    sheet.columns = widths.map((width) => ({ width }));
    return sheet;
  };

  const sheet = newSheet("Penerimaan & Pengeluaran", [5, 12, 9, 44, 17, 17, 17]);
  sheet.addRow([transactionsTitle]);
  const subtitle = sheet.addRow([form.organization.toUpperCase()]);
  subtitle.getCell(7).value = form.period;
  subtitle.getCell(7).alignment = { horizontal: "right" };
  sheet.addRow([]);

  for (const ledger of form.ledgers) {
    sheet.addRow([ledger.name]).font = { size: 13 };
    const header = sheet.addRow(transactionColumns);
    header.height = 20;
    styleCells(header, 1, 7, { border: grid, filled: true });
    header.alignment = { horizontal: "center", vertical: "middle" };
    ledger.rows.forEach((line, index) => {
      const row = sheet.addRow([index + 1, isoToUtcDate(line.date), line.code, line.label]);
      row.getCell(2).numFmt = "[$-421]d-mmm-yy";
      row.getCell(2).alignment = { horizontal: "center" };
      row.getCell(3).alignment = { horizontal: "center" };
      row.getCell(4).alignment = { wrapText: true };
      setAmount(row, 5, line.debit);
      setAmount(row, 6, line.credit);
      setAmount(row, 7, line.balance);
      styleCells(row, 1, 7, { border: grid });
      alignTop(row);
    });
    const total = sheet.addRow([]);
    total.height = 20;
    total.getCell(4).value = ledger.totalLabel;
    setAmount(total, 5, ledger.debit);
    setAmount(total, 6, ledger.credit);
    styleCells(total, 1, 7, { border: { top: gridLine, bottom: gridLine }, filled: true });
    total.alignment = { horizontal: "right", vertical: "middle" };
    sheet.addRow([]);
    sheet.addRow([]);
  }

  for (const line of [...form.summary, form.closing]) {
    const row = sheet.addRow([]);
    row.getCell(4).value = line.label;
    row.getCell(4).alignment = { horizontal: "right" };
    setAmount(row, 5, line.value);
    if (line === form.closing) styleCells(row, 4, 5, { border: doubleRuled });
  }

  const { position } = form;
  const last = position.columns.length + 2;
  const statement = newSheet("Posisi Kas", [9, 38, ...position.columns.map(() => 19)]);
  if (form.ledgers.length > 4) statement.pageSetup.orientation = "landscape";
  for (const text of [positionTitle, form.organization.toUpperCase(), form.period]) {
    const row = statement.addRow([text]);
    statement.mergeCells(row.number, 1, row.number, last);
    row.getCell(1).alignment = { horizontal: "center" };
  }
  statement.addRow([]);

  const header = statement.addRow(["KETERANGAN", "", ...position.columns]);
  header.height = 24;
  styleCells(header, 1, last, { filled: true, bold: true });
  header.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  statement.mergeCells(header.number, 1, header.number, 2);
  statement.addRow([]).height = 8;

  const addTotal = (
    { label, values }: { label: string; values: number[] },
    border?: Partial<Borders>,
  ) => {
    const row = statement.addRow([label]);
    row.getCell(1).alignment = { horizontal: "right" };
    values.forEach((value, index) => setAmount(row, index + 3, value));
    styleCells(row, 1, last, { border });
    statement.mergeCells(row.number, 1, row.number, 2);
  };
  addTotal(position.opening, ruled);
  for (const section of position.sections) {
    statement.addRow([]);
    statement.addRow([section.heading]).font = { underline: true };
    for (const line of section.rows) {
      const number = Number(line.number);
      const row = statement.addRow([Number.isNaN(number) ? line.number : number, line.name]);
      row.getCell(1).alignment = { horizontal: "right" };
      row.getCell(2).alignment = { wrapText: true };
      line.values.forEach((value, index) => setAmount(row, index + 3, value));
      alignTop(row);
    }
    addTotal({ label: section.totalLabel, values: section.totals }, ruled);
  }
  statement.addRow([]);
  addTotal(position.net);
  statement.addRow([]).height = 8;
  addTotal(position.closing, doubleRuled);

  statement.addRow([]);
  statement.addRow([signaturePlace]);
  const addSignatures = (left: string, right: string) => {
    const row = statement.addRow([left]);
    row.getCell(Math.max(3, last - 1)).value = right;
  };
  addSignatures(form.signatures.left, form.signatures.right);
  for (let line = 0; line < 4; line += 1) statement.addRow([]);
  addSignatures(signatureLine, signatureLine);

  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

/** Ledger columns that fit beside the category and total columns on upright A4. */
const PDF_LEDGERS_PER_PAGE = 4;

/** "5-Nov-26" */
function shortDate(iso: string) {
  return `${Number(iso.slice(8))}-${formatMonthShort(iso)}-${iso.slice(2, 4)}`;
}

/** Bare amounts as on the form: "1.250.000", and "-" for zero. */
function plainAmount(value: number) {
  return value === 0 ? "-" : pdfRupiah(value).replace("Rp ", "");
}

async function renderPdf(form: MonthlyForm) {
  const pdfmake = await loadPdfmake();
  const right = (text: string) => ({ text, alignment: "right" as const });
  const amount = (value: number) => ({ ...right(plainAmount(value)), noWrap: true });
  const filled = (text: string, alignment: "center" | "right", bold = false) => ({
    text,
    alignment,
    bold,
    color: `#${headerInk}`,
    fillColor: `#${headerFill}`,
    margin: [0, 2, 0, 2] as [number, number, number, number],
    verticalAlignment: "middle" as const,
  });

  const ledgerTable = (ledger: MonthlyForm["ledgers"][number]): Content => ({
    table: {
      // The ledger name repeats with the column labels on every page the table runs onto.
      headerRows: 2,
      keepWithHeaderRows: 1,
      dontBreakRows: true,
      widths: [20, 48, 34, "*", 68, 68, 68],
      body: [
        [
          {
            text: ledger.name,
            fontSize: 11,
            colSpan: 7,
            border: [false, false, false, false],
            margin: [-4, 0, 0, 0],
          },
          ...Array.from({ length: 6 }, () => ""),
        ],
        transactionColumns.map((label) => filled(label, "center")),
        ...ledger.rows.map((line, index): TableCell[] => [
          right(String(index + 1)),
          { text: shortDate(line.date), alignment: "center", noWrap: true },
          { text: line.code, alignment: "center" },
          line.label,
          amount(line.debit),
          amount(line.credit),
          amount(line.balance),
        ]),
        [
          { ...filled(ledger.totalLabel, "right"), colSpan: 4 },
          "",
          "",
          "",
          filled(plainAmount(ledger.debit), "right"),
          filled(plainAmount(ledger.credit), "right"),
          filled("", "right"),
        ],
      ],
    },
    layout: {
      hLineWidth: (index) => (index === 0 ? 0 : 0.75),
      vLineWidth: () => 0.75,
      hLineColor: () => `#${gridColor}`,
      vLineColor: () => `#${gridColor}`,
      paddingTop: () => 2.5,
      paddingBottom: () => 2.5,
    },
    margin: [0, 0, 0, 22],
  });

  /** Table without a grid: rows are ruled off by single or double lines where asked. */
  const ruledTable = (columns: number) => {
    const body: TableCell[][] = [];
    const rules = new Set<number>();
    const gaps = new Set<number>();
    const blank = (fontSize?: number) =>
      body.push(Array.from({ length: columns }, () => ({ text: " ", fontSize })));
    const rule = () => rules.add(body.length);
    return {
      add: (cells: TableCell[]) => body.push(cells),
      blank,
      rule,
      doubleRule: () => {
        rule();
        gaps.add(body.length);
        blank(1);
        rule();
      },
      build: (widths: (string | number)[], headerRows = 0): Content => ({
        table: { headerRows, dontBreakRows: true, widths, body },
        layout: {
          hLineWidth: (index) => (rules.has(index) ? 0.9 : 0),
          vLineWidth: () => 0,
          paddingTop: (index) => (gaps.has(index) ? 0 : 3),
          paddingBottom: (index) => (gaps.has(index) ? 0 : 3),
        },
      }),
    };
  };

  const summary = ruledTable(2);
  for (const line of form.summary) summary.add([right(line.label), amount(line.value)]);
  summary.doubleRule();
  summary.add([right(form.closing.label), amount(form.closing.value)]);
  summary.doubleRule();

  const { position } = form;
  const ledgerCount = form.ledgers.length;

  /** Position of ledgers `start`–`end`; every page repeats the total column. */
  const positionPage = (start: number, end: number): Content => {
    const pick = <Value>(values: Value[]) => [...values.slice(start, end), values[ledgerCount]];
    const columns = pick(position.columns);
    const table = ruledTable(columns.length + 2);
    const total = (label: string, values: number[]) =>
      table.add([{ ...right(label), colSpan: 2 }, "", ...pick(values).map(amount)]);

    table.add([
      { ...filled("KETERANGAN", "center", true), colSpan: 2 },
      "",
      ...columns.map((label) => filled(label, "center", true)),
    ]);
    table.blank(3);
    table.rule();
    total(position.opening.label, position.opening.values);
    table.rule();
    for (const section of position.sections) {
      table.blank();
      table.add([
        { text: section.heading, decoration: "underline", colSpan: 2 },
        "",
        ...columns.map(() => ""),
      ]);
      for (const line of section.rows) {
        table.add([right(line.number), line.name, ...pick(line.values).map(amount)]);
      }
      table.rule();
      total(section.totalLabel, section.totals);
      table.rule();
    }
    table.blank();
    total(position.net.label, position.net.values);
    table.blank(3);
    table.doubleRule();
    total(position.closing.label, position.closing.values);
    table.doubleRule();

    return {
      pageBreak: "before",
      stack: [
        {
          text: [positionTitle, form.organization.toUpperCase(), form.period].join("\n"),
          alignment: "center",
          fontSize: 10,
          lineHeight: 1.4,
          margin: [0, 0, 0, 10],
        },
        table.build([34, "*", ...columns.map(() => 68)], 1),
      ],
    };
  };

  const positionPages: Content[] = [];
  for (let start = 0; start === 0 || start < ledgerCount; start += PDF_LEDGERS_PER_PAGE) {
    positionPages.push(positionPage(start, Math.min(start + PDF_LEDGERS_PER_PAGE, ledgerCount)));
  }

  const signature = (place: string, role: string) => ({
    stack: [place, { text: role, margin: [0, 4, 0, 52] }, signatureLine] as Content[],
  });

  const definition: TDocumentDefinitions = {
    ...pdfBase,
    defaultStyle: { ...pdfBase.defaultStyle, color: "#000000" },
    info: { title: `${positionTitle} ${form.organization} ${form.period}` },
    // The form is two pages without page numbers; longer reports need them.
    footer: (currentPage, pageCount) =>
      pageCount > 2
        ? {
            text: `Halaman ${currentPage} dari ${pageCount}`,
            alignment: "right",
            fontSize: 7.5,
            margin: [36, 16, 36, 0],
          }
        : "",
    content: [
      { text: transactionsTitle, fontSize: 10 },
      {
        columns: [
          { text: form.organization.toUpperCase() },
          { text: form.period, alignment: "right" },
        ],
        fontSize: 10,
        margin: [0, 4, 0, 14],
      },
      ...form.ledgers.map(ledgerTable),
      // Under the KETERANGAN and DEBET columns of the tables above.
      { unbreakable: true, margin: [128, 0, 154, 0], stack: [summary.build(["*", 68])] },
      ...positionPages,
      {
        unbreakable: true,
        margin: [0, 20, 0, 0],
        columns: [
          { width: "62%", ...signature(signaturePlace, form.signatures.left) },
          signature(" ", form.signatures.right),
        ],
      },
    ],
  };

  return new Uint8Array(await pdfmake.createPdf(definition).getBuffer());
}

export function renderMonthlyReport(
  report: ConsolidatedReport,
  categories: readonly ReportCategory[],
  format: ReportFormat,
  stamp: ExportStamp,
) {
  const form = describe(report, categories);
  return format === "xlsx" ? renderXlsx(form, stamp) : renderPdf(form);
}
