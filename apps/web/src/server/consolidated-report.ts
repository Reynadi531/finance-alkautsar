import { ledgerTransaction } from "@keuangan-alkautsar/db/schema/finance";
import { and, isNull, lt, sql } from "drizzle-orm";

import type { DateRange } from "@/lib/date-range";
import { emptyDetailFilters } from "@/lib/ledger-filters";
import { combinedLedgersLabel, type LedgerRef } from "@/lib/ledgers";
import { inScope, type LedgerScope } from "@/server/ledgers";
import { buildCashReport, type LedgerRow } from "@/server/report";
import { db } from "@/services";

/** Cash movement over the period; `closing` is `opening + income − expense`. */
export type CashPosition = {
  opening: number;
  income: number;
  expense: number;
  closing: number;
};

export type ConsolidatedLedger = LedgerRef &
  CashPosition & {
    /** Its transactions in the period, oldest first; `balance` runs over this ledger only. */
    transactions: LedgerRow[];
  };

export type ConsolidatedCategory = {
  id: string;
  name: string;
  /** Period amount per ledger id; ledgers without this category are absent. */
  amounts: Map<string, number>;
  total: number;
};

export type ConsolidatedReport = {
  mosqueName: string;
  range: DateRange;
  ledgers: ConsolidatedLedger[];
  /** Sum of every ledger. */
  total: CashPosition;
  income: ConsolidatedCategory[];
  expense: ConsolidatedCategory[];
  /** Transactions in the period over every ledger. */
  incomeCount: number;
  expenseCount: number;
};

/**
 * Consolidated statement: a summary (each ledger's cash position, and period totals per category
 * and ledger) and the transactions of every ledger. The summary is added up from the listed
 * transactions, so it always agrees with them.
 */
export async function buildConsolidatedReport(
  range: DateRange,
  ledgers: readonly LedgerRef[],
): Promise<ConsolidatedReport> {
  const scope: LedgerScope = {
    ids: ledgers.map((row) => row.id),
    ledger: null,
    label: combinedLedgersLabel(true),
  };
  const [cash, openings] = await Promise.all([
    buildCashReport(
      { from: range.from, to: range.to, kind: "all", q: "", filters: emptyDetailFilters },
      scope,
    ),
    db
      .select({
        ledgerId: ledgerTransaction.ledgerId,
        balance: sql<string>`sum(case when ${ledgerTransaction.kind} = 'income' then ${ledgerTransaction.amount} else -${ledgerTransaction.amount} end)`,
      })
      .from(ledgerTransaction)
      .where(
        and(
          isNull(ledgerTransaction.deletedAt),
          inScope(scope),
          lt(ledgerTransaction.effectiveDate, range.from),
        ),
      )
      .groupBy(ledgerTransaction.ledgerId),
  ]);

  const openingOf = new Map(openings.map((row) => [row.ledgerId, Number(row.balance)]));
  const positions = new Map(
    ledgers.map((row): [string, ConsolidatedLedger] => {
      const opening = openingOf.get(row.id) ?? 0;
      return [
        row.id,
        { ...row, opening, income: 0, expense: 0, closing: opening, transactions: [] },
      ];
    }),
  );
  const categories = {
    income: new Map<string, ConsolidatedCategory>(),
    expense: new Map<string, ConsolidatedCategory>(),
  };

  for (const transaction of cash.rows) {
    const { ledgerId, categoryId, categoryName, kind, amount } = transaction;
    const position = positions.get(ledgerId)!;
    position[kind] += amount;
    position.closing += kind === "income" ? amount : -amount;
    position.transactions.push({ ...transaction, balance: position.closing });

    const row = categories[kind].get(categoryId) ?? {
      id: categoryId,
      name: categoryName,
      amounts: new Map<string, number>(),
      total: 0,
    };
    row.amounts.set(ledgerId, (row.amounts.get(ledgerId) ?? 0) + amount);
    row.total += amount;
    categories[kind].set(categoryId, row);
  }

  const byName = (rows: Map<string, ConsolidatedCategory>) =>
    [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, "id"));

  return {
    mosqueName: cash.mosqueName,
    range,
    // An archived ledger with neither balance nor movement would only add an empty column.
    ledgers: [...positions.values()].filter(
      (row) => !row.archived || row.opening !== 0 || row.transactions.length > 0,
    ),
    total: {
      opening: cash.openingBalance,
      income: cash.income,
      expense: cash.expense,
      closing: cash.closingBalance,
    },
    income: byName(categories.income),
    expense: byName(categories.expense),
    incomeCount: cash.incomeCount,
    expenseCount: cash.expenseCount,
  };
}
