import { category, ledger, ledgerTransaction } from "@keuangan-alkautsar/db/schema/finance";
import { and, asc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";

import { isReportFiltered, type ReportQuery } from "@/components/report/report-query";
import { summarizeDetailFilters } from "@/lib/ledger-filters";
import { transactionRef } from "@/lib/references";
import {
  categoryNameLookup,
  detailFilterConditions,
  matchColumn,
  searchCondition,
} from "@/server/ledger-filters";
import { inScope, type LedgerScope } from "@/server/ledgers";
import { getMosqueName } from "@/server/mosque";
import { db } from "@/services";

export type LedgerRow = {
  id: string;
  ref: string;
  kind: "income" | "expense";
  effectiveDate: string;
  /** Transaction description, or the category name when no description was recorded. */
  label: string;
  categoryId: string;
  categoryName: string;
  ledgerId: string;
  ledgerName: string;
  paymentMethod: string | null;
  recipient: string | null;
  amount: number;
  /** Cash balance right after this transaction, counting every transaction in ledger order. */
  balance: number;
};

export type CashReport = {
  mosqueName: string;
  query: ReportQuery;
  /** Ledger(s) covered, in words. */
  ledgerLabel: string;
  /** Set when the report covers exactly one ledger; otherwise rows name their own. */
  ledgerName?: string;
  /** Cash balance at the end of the day before `from` (all kinds, ledgers in scope). */
  openingBalance: number;
  /** Period totals over every transaction in the range, regardless of the kind filter. */
  income: number;
  expense: number;
  incomeCount: number;
  expenseCount: number;
  /** `openingBalance + income − expense`. */
  closingBalance: number;
  /** Rows matching the kind filter, search and detailed filter, in ledger order. */
  rows: LedgerRow[];
  /** Totals of `rows` only; equal to `income`/`expense` when nothing is filtered. */
  shownIncome: number;
  shownExpense: number;
  /** Search + detailed filter in words ("Pencarian: “infaq” · Metode: Tunai"), or "". */
  filterSummary: string;
};

const live = isNull(ledgerTransaction.deletedAt);

/**
 * The single ledger computation behind S06: the on-screen report and both export formats call
 * this, so rows, order, running balances and totals are identical everywhere.
 *
 * Running balances always follow every transaction of the ledgers in `scope`. The kind filter, search and detailed
 * filter only hide rows, so a filtered report still shows true cash balances and the true
 * closing balance.
 */
export async function buildCashReport(query: ReportQuery, scope: LedgerScope): Promise<CashReport> {
  const [mosqueName, [opening], periodRows, filterSummary] = await Promise.all([
    getMosqueName(),
    db
      .select({
        balance: sql<string>`coalesce(sum(case when ${ledgerTransaction.kind} = 'income' then ${ledgerTransaction.amount} else -${ledgerTransaction.amount} end), 0)`,
      })
      .from(ledgerTransaction)
      .where(and(live, inScope(scope), lt(ledgerTransaction.effectiveDate, query.from))),
    db
      .select({
        id: ledgerTransaction.id,
        number: ledgerTransaction.number,
        kind: ledgerTransaction.kind,
        effectiveDate: ledgerTransaction.effectiveDate,
        amount: ledgerTransaction.amount,
        description: ledgerTransaction.description,
        categoryId: category.id,
        categoryName: category.name,
        ledgerId: ledger.id,
        ledgerName: ledger.name,
        paymentMethod: ledgerTransaction.paymentMethod,
        recipient: ledgerTransaction.recipient,
        matches: matchColumn(query.q, query.filters),
      })
      .from(ledgerTransaction)
      .innerJoin(category, eq(category.id, ledgerTransaction.categoryId))
      .innerJoin(ledger, eq(ledger.id, ledgerTransaction.ledgerId))
      .where(
        and(
          live,
          inScope(scope),
          gte(ledgerTransaction.effectiveDate, query.from),
          lte(ledgerTransaction.effectiveDate, query.to),
        ),
      )
      // Deterministic order for same-day records.
      .orderBy(
        asc(ledgerTransaction.effectiveDate),
        asc(ledgerTransaction.createdAt),
        asc(ledgerTransaction.number),
      ),
    describeReportFilters(query),
  ]);

  const openingBalance = Number(opening.balance);
  let balance = openingBalance;
  let income = 0;
  let expense = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let shownIncome = 0;
  let shownExpense = 0;
  const rows: LedgerRow[] = [];

  for (const row of periodRows) {
    const amount = Number(row.amount);
    if (row.kind === "income") {
      balance += amount;
      income += amount;
      incomeCount += 1;
    } else {
      balance -= amount;
      expense += amount;
      expenseCount += 1;
    }
    if (query.kind !== "all" && row.kind !== query.kind) continue;
    if (!row.matches) continue;
    if (row.kind === "income") shownIncome += amount;
    else shownExpense += amount;
    rows.push({
      id: row.id,
      ref: transactionRef(row.kind, row.number, row.effectiveDate),
      kind: row.kind,
      effectiveDate: row.effectiveDate,
      label: row.description?.trim() || row.categoryName,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      ledgerId: row.ledgerId,
      ledgerName: row.ledgerName,
      paymentMethod: row.paymentMethod,
      recipient: row.recipient?.trim() || null,
      amount,
      balance,
    });
  }

  return {
    mosqueName,
    query,
    ledgerLabel: scope.label,
    ledgerName: scope.ledger?.name,
    openingBalance,
    income,
    expense,
    incomeCount,
    expenseCount,
    closingBalance: openingBalance + income - expense,
    rows,
    shownIncome,
    shownExpense,
    filterSummary,
  };
}

async function describeReportFilters(query: ReportQuery) {
  if (!isReportFiltered(query)) return "";
  const names =
    query.filters.categories.length > 0
      ? await db
          .select({ id: category.id, name: category.name })
          .from(category)
          .where(inArray(category.id, query.filters.categories))
      : [];
  const parts = [
    query.q.trim() ? `Pencarian: “${query.q.trim()}”` : "",
    summarizeDetailFilters(query.filters, categoryNameLookup(names)),
  ];
  return parts.filter(Boolean).join(" · ");
}

/** Number of rows a report for `query` contains (export dialog footer). */
export async function countReportRows(query: ReportQuery, scope: LedgerScope) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(ledgerTransaction)
    .innerJoin(category, eq(category.id, ledgerTransaction.categoryId))
    .where(
      and(
        live,
        inScope(scope),
        gte(ledgerTransaction.effectiveDate, query.from),
        lte(ledgerTransaction.effectiveDate, query.to),
        query.kind === "all" ? undefined : eq(ledgerTransaction.kind, query.kind),
        searchCondition(query.q),
        ...detailFilterConditions(query.filters),
      ),
    );
  return row.count;
}

/** Every transaction type, archived ones included, for the report's detailed filter. */
export async function filterCategories() {
  return db
    .select({
      id: category.id,
      name: category.name,
      code: category.code,
      kind: category.kind,
      archived: sql<boolean>`${category.archivedAt} is not null`,
    })
    .from(category)
    .orderBy(asc(category.kind), asc(category.name));
}

/** Ledger bounds for the month picker and the "Data diperbarui" stamp. */
export async function ledgerMeta(scope: LedgerScope) {
  const [row] = await db
    .select({
      firstDate: sql<
        string | null
      >`(min(${ledgerTransaction.effectiveDate}) filter (where ${ledgerTransaction.deletedAt} is null))::text`,
      lastDate: sql<
        string | null
      >`(max(${ledgerTransaction.effectiveDate}) filter (where ${ledgerTransaction.deletedAt} is null))::text`,
      // Deleting a transaction also changes the report, so it counts as an update.
      // Timestamps are stored in UTC without a zone.
      updatedAt: sql<
        string | null
      >`to_char(greatest(max(${ledgerTransaction.updatedAt}), max(${ledgerTransaction.deletedAt})), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`,
    })
    .from(ledgerTransaction)
    .where(inScope(scope));
  return {
    firstDate: row.firstDate,
    lastDate: row.lastDate,
    updatedAt: row.updatedAt,
  };
}
