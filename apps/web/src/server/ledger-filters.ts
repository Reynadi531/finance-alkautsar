import { category, ledgerTransaction } from "@keuangan-alkautsar/db/schema/finance";
import {
  and,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import type { DetailFilters } from "@/lib/ledger-filters";

/**
 * SQL for the detailed transaction filters. Every query using these must join `category`
 * (the free-text search matches category names and codes).
 */

// Same shape as `transactionRef` so references are searchable ("MSK-2026-0042").
const refSql = sql<string>`concat(case when ${ledgerTransaction.kind} = 'income' then 'MSK' else 'KLR' end, '-', to_char(${ledgerTransaction.effectiveDate}, 'YYYY'), '-', case when ${ledgerTransaction.number} < 1000 then lpad(${ledgerTransaction.number}::text, 4, '0') else ${ledgerTransaction.number}::text end)`;

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Free-text search over description, type, method, recipient and reference. */
export function searchCondition(q: string): SQL | undefined {
  const term = q.trim();
  if (!term) return undefined;
  const pattern = `%${escapeLike(term)}%`;
  return or(
    ilike(ledgerTransaction.description, pattern),
    ilike(category.name, pattern),
    ilike(category.code, pattern),
    ilike(ledgerTransaction.paymentMethod, pattern),
    ilike(ledgerTransaction.recipient, pattern),
    sql`${refSql} ilike ${pattern}`,
  );
}

/** Conditions for the detailed filter; empty when nothing is filtered. */
export function detailFilterConditions(filters: DetailFilters): SQL[] {
  const conditions: SQL[] = [];
  if (filters.categories.length > 0) {
    conditions.push(inArray(ledgerTransaction.categoryId, filters.categories));
  }
  if (filters.methods.length > 0) {
    const named = filters.methods.filter((method) => method !== "none");
    const parts: SQL[] = [];
    if (named.length > 0) parts.push(inArray(ledgerTransaction.paymentMethod, named));
    if (filters.methods.includes("none")) parts.push(isNull(ledgerTransaction.paymentMethod));
    conditions.push(or(...parts)!);
  }
  if (filters.min !== undefined) conditions.push(gte(ledgerTransaction.amount, filters.min));
  if (filters.max !== undefined) conditions.push(lte(ledgerTransaction.amount, filters.max));
  if (filters.scale) conditions.push(eq(ledgerTransaction.scale, filters.scale));
  if (filters.proof === "with") conditions.push(isNotNull(ledgerTransaction.proofFileId));
  if (filters.proof === "without") conditions.push(isNull(ledgerTransaction.proofFileId));
  if (filters.from) conditions.push(gte(ledgerTransaction.effectiveDate, filters.from));
  if (filters.to) conditions.push(lte(ledgerTransaction.effectiveDate, filters.to));
  return conditions;
}

/**
 * A boolean column that is true when the row passes search + detailed filter. Used by the cash
 * report, which must read every row (running balances) but only show the matching ones.
 */
export function matchColumn(q: string, filters: DetailFilters) {
  const condition = and(searchCondition(q), ...detailFilterConditions(filters));
  return condition ? sql<boolean>`coalesce((${condition}), false)` : sql<boolean>`true`;
}

/** Names for the selected category ids, for filter descriptions in exports and audit notes. */
export function categoryNameLookup(rows: readonly { id: string; name: string }[]) {
  const names = new Map(rows.map((row) => [row.id, row.name]));
  return (id: string) => names.get(id) ?? "Tipe terhapus";
}
