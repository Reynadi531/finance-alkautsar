import z from "zod";

import {
  currentMonthRange,
  endOfMonth,
  formatRange,
  startOfMonth,
  type DateRange,
} from "@/lib/date-range";
import {
  detailFiltersSchema,
  emptyDetailFilters,
  hasDetailFilters,
  type DetailFilters,
} from "@/lib/ledger-filters";
import { ledgerIdSchema } from "@/lib/ledgers";

/** Client-safe pieces of the S06 cash report shared by the screen, server, and export route. */

export const reportKinds = ["all", "income", "expense"] as const;
export type ReportKind = (typeof reportKinds)[number];

export const reportKindLabels: Record<ReportKind, string> = {
  all: "Semua transaksi",
  income: "Pemasukan",
  expense: "Pengeluaran",
};

export const reportFormats = ["xlsx", "pdf"] as const;
export type ReportFormat = (typeof reportFormats)[number];

/**
 * `detail` lists transactions; `consolidated` compares every ledger and their total; `monthly`
 * prints the same figures on the DKM's monthly form, with room for signatures.
 */
export const reportTypes = ["detail", "consolidated", "monthly"] as const;
export type ReportType = (typeof reportTypes)[number];

export const reportTypeLabels: Record<ReportType, string> = {
  detail: "Laporan kas",
  consolidated: "Laporan konsolidasi",
  monthly: "Laporan bulanan",
};

export const invalidRangeMessage = "Tanggal akhir tidak boleh sebelum tanggal mulai.";

/** The report period from the URL, or the current month; a reversed range is rejected (flagged). */
export function resolveReportRange(search: Partial<DateRange>): DateRange & { rejected: boolean } {
  if (search.from && search.to) {
    if (search.from <= search.to) return { from: search.from, to: search.to, rejected: false };
    return { ...currentMonthRange(), rejected: true };
  }
  return { ...currentMonthRange(), rejected: false };
}

/** The detailed filter without its date range: the report period already is one. */
export const reportFiltersSchema = detailFiltersSchema.omit({ from: true, to: true });
export type ReportFilters = Omit<DetailFilters, "from" | "to">;

/** Ledger, inclusive date range, kind filter, free-text search and detailed filter. */
export const reportQuerySchema = z
  .object({
    /** Omitted: every ledger the user may open. */
    ledger: ledgerIdSchema.optional(),
    from: z.iso.date({ error: "Tanggal mulai tidak valid." }),
    to: z.iso.date({ error: "Tanggal akhir tidak valid." }),
    kind: z.enum(reportKinds, { error: "Cakupan data tidak valid." }).default("all"),
    q: z.string().trim().max(100).default(""),
    filters: reportFiltersSchema.default(emptyDetailFilters),
  })
  .refine((query) => query.from <= query.to, { message: invalidRangeMessage, path: ["to"] });

export type ReportQuery = DateRange & {
  ledger?: string;
  kind: ReportKind;
  q: string;
  filters: ReportFilters;
};

/** True when search or the detailed filter hides rows (beyond the kind filter). */
export function isReportFiltered(query: Pick<ReportQuery, "q" | "filters">) {
  return query.q.trim() !== "" || hasDetailFilters(query.filters);
}

const monthShort = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function isFullMonth({ from, to }: DateRange) {
  return from === startOfMonth(from) && to === endOfMonth(from);
}

function fileNamePart(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-");
}

function mosqueFileNamePart(mosqueName: string) {
  return fileNamePart(mosqueName.replace(/^masjid\s+/i, "")) || "Masjid";
}

function periodFileNamePart(range: DateRange) {
  if (isFullMonth(range)) {
    return `${monthShort[Number(range.from.slice(5, 7)) - 1]}-${range.from.slice(0, 4)}`;
  }
  return range.from === range.to ? range.from : `${range.from}-sd-${range.to}`;
}

/** "Laporan-Konsolidasi-Al-Kautsar-Okt-2026.xlsx", for reports over every ledger. */
export function allLedgersFileName(
  type: Exclude<ReportType, "detail">,
  mosqueName: string,
  range: DateRange,
  format: ReportFormat,
) {
  const subject = type === "monthly" ? "Laporan-Bulanan" : "Laporan-Konsolidasi";
  return `${subject}-${mosqueFileNamePart(mosqueName)}-${periodFileNamePart(range)}.${format}`;
}

/**
 * "Laporan-Kas-Zakat-Al-Kautsar-Okt-2026.xlsx", or with ISO dates for a custom range.
 * `ledgerName` is omitted when the report combines several ledgers.
 */
export function reportFileName(
  mosqueName: string,
  ledgerName: string | undefined,
  query: ReportQuery,
  format: ReportFormat,
) {
  // "Kas Zakat" → "Zakat": the prefix already says "Kas".
  const ledger = ledgerName ? fileNamePart(ledgerName.replace(/^kas\s+/i, "")) : "";
  const subject = ["Laporan-Kas", ledger, mosqueFileNamePart(mosqueName)].filter(Boolean).join("-");
  const scope = query.kind === "all" ? "" : `-${reportKindLabels[query.kind]}`;
  const filtered = isReportFiltered(query) ? "-Terfilter" : "";
  return `${subject}-${periodFileNamePart(query)}${scope}${filtered}.${format}`;
}

/** "Masjid Al-Kautsar · 1–31 Oktober 2026". */
export function reportTitle(mosqueName: string, range: DateRange) {
  return `${mosqueName} · ${formatRange(range)}`;
}

/** "84 KB" / "1,2 MB". */
export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
}
