import type { Worksheet } from "exceljs";
import type { Content, ContentTable, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";

import type { ReportFormat } from "@/components/report/report-query";
import { formatRange, formatTableDate, formatTimestamp } from "@/lib/date-range";
import type {
  ConsolidatedCategory,
  ConsolidatedLedger,
  ConsolidatedReport,
} from "@/server/consolidated-report";
import {
  isoToUtcDate,
  loadPdfmake,
  pdfBase,
  pdfMuted,
  pdfRupiah,
  rupiahFormat,
} from "@/server/report-export";

type ExportStamp = { exportedBy: string; exportedAt: Date };

const title = "Laporan Konsolidasi Kas";
const consolidatedLabel = "Konsolidasi";
const emptyMessage = "Tidak ada transaksi pada periode ini.";

/** Columns of a ledger's page. A cash ledger debits money in and credits money out. */
const breakdownColumns = {
  text: ["Tanggal", "No. referensi", "Keterangan", "Tipe transaksi", "Penerima", "Metode"],
  amount: ["Debit (masuk)", "Kredit (keluar)", "Saldo"],
};

const summarySheet = "Ringkasan";
const categorySheet = "Per Tipe Transaksi";

/** Valid, unique Excel sheet names: at most 31 characters, none of `\\ / ? * : [ ]`. */
function ledgerSheetNames(ledgers: readonly ConsolidatedLedger[]) {
  // "History" is reserved by Excel; names are compared without case.
  const taken = new Set([summarySheet, categorySheet, "History"].map((name) => name.toLowerCase()));
  return ledgers.map((ledger) => {
    const base =
      ledger.name
        .replace(/[\\/?*:[\]]/g, " ")
        .replace(/\s+/g, " ")
        .replace(/^[\s']+|[\s']+$/g, "") || "Buku kas";
    for (let copy = 1; ; copy += 1) {
      const suffix = copy === 1 ? "" : ` (${copy})`;
      const name = base.slice(0, 31 - suffix.length).replace(/[\s']+$/, "") + suffix;
      if (taken.has(name.toLowerCase())) continue;
      taken.add(name.toLowerCase());
      return name;
    }
  });
}

const notes = [
  "Konsolidasi menjumlahkan seluruh buku kas, termasuk yang diarsipkan bila masih bersaldo atau bertransaksi. Laporan ini hanya mencakup transaksi yang tercatat.",
  "Pemindahan dana antarbuku yang dicatat sebagai pengeluaran dan pemasukan ikut terhitung pada kedua total; saldo akhir konsolidasi tidak terpengaruh.",
];

/** Everything both formats print, so the spreadsheet and the PDF always match. */
function describe(report: ConsolidatedReport, stamp: ExportStamp) {
  const { range, ledgers, total } = report;
  const net = (row: { income: number; expense: number }) => row.income - row.expense;
  const amounts = (row: ConsolidatedCategory) => ({
    label: row.name,
    values: ledgers.map((ledger) => row.amounts.get(ledger.id) ?? 0),
    total: row.total,
  });
  return {
    period: `${formatRange(range)} (${range.from} s.d. ${range.to})`,
    exported: `${formatTimestamp(stamp.exportedAt)} WIB oleh ${stamp.exportedBy}`,
    ledgerNames: ledgers.map((row) => (row.archived ? `${row.name} (diarsipkan)` : row.name)),
    sections: [
      {
        heading: "Pemasukan",
        rows: report.income.map(amounts),
        totalLabel: "Total pemasukan",
        totals: ledgers.map((row) => row.income),
        total: total.income,
      },
      {
        heading: "Pengeluaran",
        rows: report.expense.map(amounts),
        totalLabel: "Total pengeluaran",
        totals: ledgers.map((row) => row.expense),
        total: total.expense,
      },
    ],
    net: { label: "Selisih periode", values: ledgers.map(net), total: net(total) },
  };
}

async function renderXlsx(report: ConsolidatedReport, stamp: ExportStamp) {
  const { default: ExcelJS } = await import("exceljs");
  const info = describe(report, stamp);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = stamp.exportedBy;
  workbook.created = stamp.exportedAt;
  workbook.title = `${title} ${report.mosqueName}`;

  const pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  } as const;
  const muted = { argb: "FF69766F" };

  const addTitle = (sheet: Worksheet, subtitle: string) => {
    sheet.addRow([title]).font = { bold: true, size: 16 };
    sheet.addRow([report.mosqueName]).font = { bold: true, size: 12 };
    sheet.addRow([subtitle]);
    sheet.addRow([`Periode: ${info.period}`]);
    sheet.addRow([`Diekspor: ${info.exported}`]).font = { color: muted };
    sheet.addRow([]);
  };
  /** Labels from column `firstAmount` on head amounts and align right like them. */
  const addHeader = (sheet: Worksheet, labels: string[], firstAmount = 2) => {
    const row = sheet.addRow(labels);
    row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    row.eachCell((cell, column) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF003C91" } };
      cell.alignment = {
        vertical: "middle",
        horizontal: column < firstAmount ? "left" : "right",
        wrapText: true,
      };
    });
    sheet.views = [{ state: "frozen", xSplit: firstAmount === 2 ? 1 : 0, ySplit: row.number }];
    return row.number;
  };
  const addAmounts = (sheet: Worksheet, label: string, values: number[], isTotal = false) => {
    const row = sheet.addRow([label, ...values]);
    row.eachCell((cell, column) => {
      if (column > 1) cell.numFmt = rupiahFormat;
      if (isTotal) cell.border = { top: { style: "thin" } };
      if (isTotal || column === values.length + 1) cell.font = { bold: true };
    });
  };
  const addNotes = (sheet: Worksheet) => {
    sheet.addRow([]);
    for (const note of notes) {
      sheet.addRow([note]).font = { italic: true, size: 9, color: muted };
    }
  };

  const summary = workbook.addWorksheet(summarySheet, { pageSetup });
  summary.columns = [{ width: 36 }, ...Array.from({ length: 4 }, () => ({ width: 20 }))];
  addTitle(summary, "Posisi kas per buku kas");
  addHeader(summary, ["Buku kas", "Saldo awal", "Pemasukan", "Pengeluaran", "Saldo akhir"]);
  report.ledgers.forEach((row, index) =>
    addAmounts(summary, info.ledgerNames[index], [
      row.opening,
      row.income,
      row.expense,
      row.closing,
    ]),
  );
  const { total } = report;
  addAmounts(
    summary,
    consolidatedLabel,
    [total.opening, total.income, total.expense, total.closing],
    true,
  );
  addNotes(summary);

  const detail = workbook.addWorksheet(categorySheet, { pageSetup });
  detail.columns = [
    { width: 36 },
    ...Array.from({ length: report.ledgers.length + 1 }, () => ({ width: 20 })),
  ];
  addTitle(detail, "Pemasukan dan pengeluaran per tipe transaksi");
  addHeader(detail, ["Tipe transaksi", ...info.ledgerNames, consolidatedLabel]);
  for (const section of info.sections) {
    detail.addRow([section.heading]).font = { bold: true };
    if (section.rows.length === 0) {
      detail.addRow([emptyMessage]).font = { italic: true, color: muted };
    }
    for (const row of section.rows) addAmounts(detail, row.label, [...row.values, row.total]);
    addAmounts(detail, section.totalLabel, [...section.totals, section.total], true);
    detail.addRow([]);
  }
  addAmounts(detail, info.net.label, [...info.net.values, info.net.total], true);

  const sheetNames = ledgerSheetNames(report.ledgers);
  report.ledgers.forEach((ledger, index) => {
    const sheet = workbook.addWorksheet(sheetNames[index], { pageSetup });
    sheet.columns = [14, 16, 40, 22, 24, 14, 20, 20, 20].map((width) => ({ width }));
    addTitle(sheet, `Rincian transaksi ${info.ledgerNames[index]}`);
    const labels = [...breakdownColumns.text, ...breakdownColumns.amount];
    const headerRow = addHeader(sheet, labels, breakdownColumns.text.length + 1);
    const addLine = (
      date: string,
      texts: [ref: string, label: string, category: string, recipient: string, method: string],
      amounts: [debit: number | null, credit: number | null, balance: number],
      bold = false,
    ) => {
      const row = sheet.addRow([isoToUtcDate(date), ...texts, ...amounts]);
      row.getCell(1).numFmt = "[$-421]dd mmm yyyy";
      for (const column of [7, 8, 9]) row.getCell(column).numFmt = rupiahFormat;
      if (bold) row.font = { bold: true };
      return row;
    };
    addLine(
      report.range.from,
      ["", "Saldo awal periode", "", "", ""],
      [null, null, ledger.opening],
      true,
    );
    for (const row of ledger.transactions) {
      addLine(
        row.effectiveDate,
        [row.ref, row.label, row.categoryName, row.recipient ?? "", row.paymentMethod ?? ""],
        [
          row.kind === "income" ? row.amount : null,
          row.kind === "expense" ? row.amount : null,
          row.balance,
        ],
      );
    }
    if (ledger.transactions.length === 0) {
      sheet.addRow(["", "", emptyMessage]).font = { italic: true, color: muted };
    }
    addLine(
      report.range.to,
      ["", "Saldo akhir periode", "", "", ""],
      [ledger.income, ledger.expense, ledger.closing],
      true,
    ).eachCell({ includeEmpty: true }, (cell) => {
      cell.border = { top: { style: "thin" } };
    });
    sheet.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: headerRow, column: labels.length },
    };
  });

  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

/** Ledger columns that fit beside the label and consolidated columns on landscape A4. */
const PDF_LEDGERS_PER_TABLE = 5;

async function renderPdf(report: ConsolidatedReport, stamp: ExportStamp) {
  const pdfmake = await loadPdfmake();
  const info = describe(report, stamp);

  const amount = (value: number, bold = false): TableCell => ({
    text: pdfRupiah(value),
    alignment: "right",
    bold,
    noWrap: true,
  });
  const heading = (label: string, right = true): TableCell => ({
    text: label.toUpperCase(),
    style: "th",
    alignment: right ? "right" : "left",
  });
  /** The last of `headerRows` holds the column labels; `totals` are ruled off above. */
  const table = (
    body: TableCell[][],
    widths: (string | number)[],
    totals: number[],
    headerRows = 1,
  ): ContentTable => ({
    table: { headerRows, dontBreakRows: true, widths, body },
    layout: {
      fillColor: (rowIndex) => (rowIndex === headerRows - 1 ? "#F4F7F8" : null),
      hLineWidth: (index, node) =>
        index <= headerRows || index === node.table.body.length
          ? 0
          : totals.includes(index)
            ? 1
            : 0.5,
      hLineColor: (index) => (totals.includes(index) ? "#17241D" : "#E6EBE8"),
      vLineWidth: () => 0,
      paddingTop: () => 5,
      paddingBottom: () => 5,
    },
    margin: [0, 0, 0, 16],
  });

  const positionBody: TableCell[][] = [
    [
      heading("Buku kas", false),
      heading("Saldo awal"),
      heading("Pemasukan"),
      heading("Pengeluaran"),
      heading("Saldo akhir"),
    ],
    ...report.ledgers.map((row, index): TableCell[] => [
      info.ledgerNames[index],
      amount(row.opening),
      amount(row.income),
      amount(row.expense),
      amount(row.closing, true),
    ]),
    [
      { text: consolidatedLabel, bold: true },
      amount(report.total.opening, true),
      amount(report.total.income, true),
      amount(report.total.expense, true),
      amount(report.total.closing, true),
    ],
  ];

  /** Categories against ledgers `start`–`end`; every table repeats the consolidated column. */
  const categoryTable = (start: number, end: number): Content => {
    const names = info.ledgerNames.slice(start, end);
    const columns = names.length + 2;
    const spanning = (cell: object): TableCell[] => [
      { ...cell, colSpan: columns } as TableCell,
      ...Array.from({ length: columns - 1 }, () => ""),
    ];
    const line = (label: string, values: number[], total: number, bold = false): TableCell[] => [
      { text: label, bold },
      ...values.slice(start, end).map((value) => amount(value, bold)),
      amount(total, true),
    ];
    const totalRows: number[] = [];
    const body: TableCell[][] = [
      [
        heading("Tipe transaksi", false),
        ...names.map((name) => heading(name)),
        heading(consolidatedLabel),
      ],
    ];
    for (const section of info.sections) {
      body.push(spanning({ text: section.heading, bold: true }));
      if (section.rows.length === 0) {
        body.push(spanning({ text: emptyMessage, italics: true, color: pdfMuted }));
      }
      for (const row of section.rows) body.push(line(row.label, row.values, row.total));
      totalRows.push(body.length);
      body.push(line(section.totalLabel, section.totals, section.total, true));
    }
    totalRows.push(body.length);
    body.push(line(info.net.label, info.net.values, info.net.total, true));
    return table(body, [130, ...names.map(() => "*"), 95], totalRows);
  };

  const ledgerCount = report.ledgers.length;
  const categoryTables: Content[] = [];
  for (let start = 0; start < ledgerCount; start += PDF_LEDGERS_PER_TABLE) {
    const end = Math.min(start + PDF_LEDGERS_PER_TABLE, ledgerCount);
    const part =
      ledgerCount > PDF_LEDGERS_PER_TABLE
        ? ` · buku kas ${start + 1}–${end} dari ${ledgerCount}`
        : "";
    categoryTables.push(
      { text: `Per tipe transaksi${part}`, style: "section", headlineLevel: 1 },
      categoryTable(start, end),
    );
  }

  // A new object per cell: pdfmake renders a reused node only once.
  const none = (): TableCell => ({ text: "—", color: "#9AA49F", alignment: "right" });
  const columnCount = breakdownColumns.text.length + breakdownColumns.amount.length;
  const spanningRow = (cell: object): TableCell[] => [
    { ...cell, colSpan: columnCount } as TableCell,
    ...Array.from({ length: columnCount - 1 }, () => ""),
  ];
  const balanceLine = (
    date: string,
    label: string,
    amounts: [debit: TableCell, credit: TableCell, balance: TableCell],
  ): TableCell[] => [
    { text: formatTableDate(date), bold: true, noWrap: true },
    "",
    { text: label, bold: true },
    "",
    "",
    "",
    ...amounts,
  ];

  /** A ledger's transactions on their own page(s); its name repeats with the column labels. */
  const ledgerPage = (ledger: ConsolidatedLedger, index: number): Content => {
    const body: TableCell[][] = [
      spanningRow({
        text: `Rincian transaksi ${info.ledgerNames[index]}`,
        fontSize: 11,
        bold: true,
      }),
      [
        ...breakdownColumns.text.map((label) => heading(label, false)),
        ...breakdownColumns.amount.map((label) => heading(label)),
      ],
      balanceLine(report.range.from, "Saldo awal periode", [
        none(),
        none(),
        amount(ledger.opening, true),
      ]),
      ...ledger.transactions.map((row): TableCell[] => [
        { text: formatTableDate(row.effectiveDate), noWrap: true },
        { text: row.ref, color: pdfMuted, noWrap: true },
        row.label,
        row.categoryName,
        row.recipient ?? "",
        row.paymentMethod ?? "",
        row.kind === "income" ? amount(row.amount) : none(),
        row.kind === "expense" ? amount(row.amount) : none(),
        amount(row.balance, true),
      ]),
      ...(ledger.transactions.length === 0
        ? [spanningRow({ text: emptyMessage, italics: true, color: pdfMuted, alignment: "center" })]
        : []),
      balanceLine(report.range.to, "Saldo akhir periode", [
        amount(ledger.income, true),
        amount(ledger.expense, true),
        amount(ledger.closing, true),
      ]),
    ];
    const widths = [52, 70, "*", 82, 82, 48, 78, 78, 84];
    return { ...table(body, widths, [body.length - 1], 2), pageBreak: "before" };
  };

  const definition: TDocumentDefinitions = {
    ...pdfBase,
    pageOrientation: "landscape",
    info: { title: `${title} ${report.mosqueName} ${formatRange(report.range)}` },
    styles: { ...pdfBase.styles, section: { fontSize: 11, bold: true, margin: [0, 0, 0, 6] } },
    // Keep a section title on the same page as the start of its table.
    pageBreakBefore: (node, nodes) =>
      node.headlineLevel === 1 && nodes.getFollowingNodesOnPage().length < 12,
    footer: (currentPage, pageCount) => ({
      columns: [
        { text: `${report.mosqueName} · ${formatRange(report.range)}`, color: pdfMuted },
        { text: `Halaman ${currentPage} dari ${pageCount}`, alignment: "right", color: pdfMuted },
      ],
      fontSize: 7.5,
      margin: [36, 16, 36, 0],
    }),
    content: [
      { text: title.toUpperCase(), style: "eyebrow" },
      { text: report.mosqueName, style: "title" },
      { text: `Periode: ${info.period}`, margin: [0, 6, 0, 0] },
      {
        text: `Diekspor: ${info.exported}`,
        color: pdfMuted,
        fontSize: 8,
        margin: [0, 2, 0, 14],
      },
      { text: "Posisi kas per buku kas", style: "section" },
      table(positionBody, ["*", 110, 110, 110, 110], [positionBody.length - 1]),
      ...categoryTables,
      ...notes.map((note, index): Content => ({
        text: note,
        fontSize: 8,
        color: pdfMuted,
        margin: [0, index === 0 ? 0 : 4, 0, 0],
      })),
      ...report.ledgers.map(ledgerPage),
    ],
  };

  return new Uint8Array(await pdfmake.createPdf(definition).getBuffer());
}

export function renderConsolidatedReport(
  report: ConsolidatedReport,
  format: ReportFormat,
  stamp: ExportStamp,
) {
  return format === "xlsx" ? renderXlsx(report, stamp) : renderPdf(report, stamp);
}
