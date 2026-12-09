import z from "zod";

import {
  MAX_AMOUNT,
  paymentMethods,
  transactionScaleLabels,
  transactionScales,
} from "@/components/transactions/constants";
import { formatTableDate, isoDateSchema } from "@/lib/date-range";
import { formatRupiah } from "@/lib/money";

/**
 * Detailed transaction filters shared by Uang Masuk, Uang Keluar and Laporan kas: transaction
 * type (category), payment method, scale (kecil/besar), amount range, proof attachment and an
 * optional date range.
 * Client-safe; the SQL lives in `server/ledger-filters.ts`.
 */

/** "none" matches transactions recorded without a payment method. */
export const methodFilters = [...paymentMethods, "none"] as const;
export type MethodFilter = (typeof methodFilters)[number];

export const methodFilterLabels: Record<MethodFilter, string> = {
  Tunai: "Tunai",
  Transfer: "Transfer",
  QRIS: "QRIS",
  none: "Tanpa metode",
};

export const proofFilters = ["with", "without"] as const;
export type ProofFilter = (typeof proofFilters)[number];

export const proofFilterLabels: Record<ProofFilter, string> = {
  with: "Ada bukti",
  without: "Tanpa bukti",
};

export const scaleFilters = transactionScales;
export type ScaleFilter = (typeof scaleFilters)[number];
export const scaleFilterLabels = transactionScaleLabels;

const MAX_CATEGORY_FILTERS = 100;

/** Parsed filters, as the server functions receive them. */
export const detailFiltersSchema = z.object({
  categories: z.array(z.string().min(1).max(64)).max(MAX_CATEGORY_FILTERS).default([]),
  methods: z.array(z.enum(methodFilters)).max(methodFilters.length).default([]),
  min: z.number().int().min(0).max(MAX_AMOUNT).optional(),
  max: z.number().int().min(0).max(MAX_AMOUNT).optional(),
  scale: z.enum(scaleFilters).optional(),
  proof: z.enum(proofFilters).optional(),
  /** Inclusive date bounds; either side may be open. */
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
export type DetailFilters = z.infer<typeof detailFiltersSchema>;

export const emptyDetailFilters: DetailFilters = { categories: [], methods: [] };

// --- URL form -----------------------------------------------------------------------

const listParam = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .optional()
  .catch(undefined);
const amountParam = z.coerce.number().int().min(0).max(MAX_AMOUNT).optional().catch(undefined);
const dateParam = isoDateSchema.optional().catch(undefined);

/**
 * Search params of the detailed filter (`?cat=id1,id2&method=Tunai,none&min=100000&max=500000
 * &skala=besar&proof=with&from=2026-10-01&to=2026-10-15`). Also used by the export API routes. Invalid
 * values are dropped instead of failing the page.
 */
export const detailFilterSearchShape = {
  cat: listParam,
  method: listParam,
  min: amountParam,
  max: amountParam,
  skala: z.enum(scaleFilters).optional().catch(undefined),
  proof: z.enum(proofFilters).optional().catch(undefined),
  from: dateParam,
  to: dateParam,
};
export const detailFilterSearchSchema = z.object(detailFilterSearchShape);
export type DetailFilterSearch = z.infer<typeof detailFilterSearchSchema>;

/** Search-param keys owned by the detailed filter, for clearing them all at once. */
export const detailFilterKeys = Object.keys(
  detailFilterSearchShape,
) as (keyof DetailFilterSearch)[];

function splitList(value: string | undefined) {
  if (!value) return [];
  return [
    ...new Set(
      value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

function isMethodFilter(value: string): value is MethodFilter {
  return (methodFilters as readonly string[]).includes(value);
}

/**
 * URL params → filters. A reversed amount or date range is swapped rather than rejected, and a
 * zero minimum is dropped, so every link resolves to something sensible.
 */
export function detailFiltersFromSearch(search: DetailFilterSearch): DetailFilters {
  let { min, max, from, to } = search;
  if (min === 0) min = undefined;
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  if (from && to && from > to) [from, to] = [to, from];
  return {
    categories: splitList(search.cat).slice(0, MAX_CATEGORY_FILTERS),
    methods: splitList(search.method).filter(isMethodFilter),
    min,
    max,
    scale: search.skala,
    proof: search.proof,
    from,
    to,
  };
}

/** Filters → URL params; empty filters become `undefined` so they leave the URL. */
export function detailFiltersToSearch(filters: DetailFilters): DetailFilterSearch {
  return {
    cat: filters.categories.length ? filters.categories.join(",") : undefined,
    method: filters.methods.length ? filters.methods.join(",") : undefined,
    min: filters.min,
    max: filters.max,
    skala: filters.scale,
    proof: filters.proof,
    from: filters.from,
    to: filters.to,
  };
}

/** Appends the filters to plain query params (export links). */
export function appendDetailFilters(params: URLSearchParams, filters: DetailFilters) {
  for (const [key, value] of Object.entries(detailFiltersToSearch(filters))) {
    if (value !== undefined) params.set(key, String(value));
  }
  return params;
}

/** Parses the filters from plain query params (export API routes). */
export function detailFiltersFromParams(params: URLSearchParams) {
  const raw: Record<string, string> = {};
  for (const key of detailFilterKeys) {
    const value = params.get(key);
    if (value !== null) raw[key] = value;
  }
  return detailFiltersFromSearch(detailFilterSearchSchema.parse(raw));
}

// --- Description --------------------------------------------------------------------

/** Removable pieces of the active filter, for the chip row and the export notes. */
export type FilterChip = {
  key: string;
  /** "Tipe", "Metode", "Skala", ... */
  group: string;
  label: string;
  /** The filters with this chip removed. */
  without: DetailFilters;
};

export function amountRangeLabel(min: number | undefined, max: number | undefined) {
  if (min !== undefined && max !== undefined) {
    return min === max ? formatRupiah(min) : `${formatRupiah(min)} – ${formatRupiah(max)}`;
  }
  if (min !== undefined) return `≥ ${formatRupiah(min)}`;
  if (max !== undefined) return `≤ ${formatRupiah(max)}`;
  return null;
}

export function dateRangeLabel(from: string | undefined, to: string | undefined) {
  if (from && to) {
    return from === to
      ? formatTableDate(from)
      : `${formatTableDate(from)} – ${formatTableDate(to)}`;
  }
  if (from) return `Sejak ${formatTableDate(from)}`;
  if (to) return `Sampai ${formatTableDate(to)}`;
  return null;
}

export function describeDetailFilters(
  filters: DetailFilters,
  categoryName: (id: string) => string,
): FilterChip[] {
  const chips: FilterChip[] = [];
  const dates = dateRangeLabel(filters.from, filters.to);
  if (dates) {
    chips.push({
      key: "dates",
      group: "Tanggal",
      label: dates,
      without: { ...filters, from: undefined, to: undefined },
    });
  }
  for (const id of filters.categories) {
    chips.push({
      key: `cat:${id}`,
      group: "Tipe",
      label: categoryName(id),
      without: { ...filters, categories: filters.categories.filter((item) => item !== id) },
    });
  }
  for (const method of filters.methods) {
    chips.push({
      key: `method:${method}`,
      group: "Metode",
      label: methodFilterLabels[method],
      without: { ...filters, methods: filters.methods.filter((item) => item !== method) },
    });
  }
  if (filters.scale) {
    chips.push({
      key: "scale",
      group: "Skala",
      label: scaleFilterLabels[filters.scale],
      without: { ...filters, scale: undefined },
    });
  }
  const amount = amountRangeLabel(filters.min, filters.max);
  if (amount) {
    chips.push({
      key: "amount",
      group: "Jumlah",
      label: amount,
      without: { ...filters, min: undefined, max: undefined },
    });
  }
  if (filters.proof) {
    chips.push({
      key: "proof",
      group: "Bukti",
      label: proofFilterLabels[filters.proof],
      without: { ...filters, proof: undefined },
    });
  }
  return chips;
}

/** "Tipe: Infaq Jumat, Zakat · Metode: Tunai · Jumlah: ≥ Rp 100.000" (export headers, audit). */
export function summarizeDetailFilters(
  filters: DetailFilters,
  categoryName: (id: string) => string,
) {
  const groups = new Map<string, string[]>();
  for (const chip of describeDetailFilters(filters, categoryName)) {
    groups.set(chip.group, [...(groups.get(chip.group) ?? []), chip.label]);
  }
  return [...groups].map(([group, labels]) => `${group}: ${labels.join(", ")}`).join(" · ");
}

export function hasDetailFilters(filters: DetailFilters) {
  return (
    filters.categories.length > 0 ||
    filters.methods.length > 0 ||
    filters.min !== undefined ||
    filters.max !== undefined ||
    filters.scale !== undefined ||
    filters.proof !== undefined ||
    filters.from !== undefined ||
    filters.to !== undefined
  );
}

/** Number of filter groups in use (badge on the "Filter" button). */
export function countDetailFilters(filters: DetailFilters) {
  return [
    filters.categories.length > 0,
    filters.methods.length > 0,
    filters.min !== undefined || filters.max !== undefined,
    filters.scale !== undefined,
    filters.proof !== undefined,
    filters.from !== undefined || filters.to !== undefined,
  ].filter(Boolean).length;
}
