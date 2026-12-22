import { createServerFn } from "@tanstack/react-start";
import z from "zod";

import { reportQuerySchema } from "@/components/report/report-query";
import { authMiddleware } from "@/middleware/auth";
import { financeStaff, requireRole } from "@/server/authz";
import { buildConsolidatedReport } from "@/server/consolidated-report";
import { accessibleLedgers, hasAllLedgers, resolveLedgerScope } from "@/server/ledgers";
import { buildCashReport, countReportRows, filterCategories, ledgerMeta } from "@/server/report";

/** Ledger rows per page on the S06 screen (opening/carried balance rows come on top). */
export const LEDGER_PAGE_SIZE = 8;

export type CashReportPage = Awaited<ReturnType<typeof getCashReport>>;

/** S06 screen data: full-period computation, then one page of rows with balances intact. */
export const getCashReport = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(reportQuerySchema.and(z.object({ page: z.number().int().min(1).default(1) })))
  .handler(async ({ context, data }) => {
    const actor = requireRole(context.session, financeStaff);
    const { page: requestedPage, ...query } = data;
    const scope = await resolveLedgerScope(actor, query.ledger);
    const [report, meta, categories] = await Promise.all([
      buildCashReport(query, scope),
      ledgerMeta(scope),
      filterCategories(),
    ]);

    const total = report.rows.length;
    const pageCount = Math.max(1, Math.ceil(total / LEDGER_PAGE_SIZE));
    const page = Math.min(requestedPage, pageCount);
    const start = (page - 1) * LEDGER_PAGE_SIZE;
    const rows = report.rows.slice(start, start + LEDGER_PAGE_SIZE);
    // Balance carried onto this page: the running balance after the last row of the previous page.
    const carriedBalance = start === 0 ? report.openingBalance : report.rows[start - 1].balance;

    return {
      mosqueName: report.mosqueName,
      query: report.query,
      ledgerLabel: report.ledgerLabel,
      openingBalance: report.openingBalance,
      income: report.income,
      expense: report.expense,
      incomeCount: report.incomeCount,
      expenseCount: report.expenseCount,
      closingBalance: report.closingBalance,
      shownIncome: report.shownIncome,
      shownExpense: report.shownExpense,
      total,
      page,
      pageSize: LEDGER_PAGE_SIZE,
      rows,
      carriedBalance,
      filterSummary: report.filterSummary,
      categories,
      meta,
    };
  });

/**
 * Summary of the consolidated statement. Each ledger's own page reads `getCashReport`. Null
 * without access to all ledgers.
 */
export const getConsolidatedReport = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ from: z.iso.date(), to: z.iso.date() }))
  .handler(async ({ context, data }) => {
    const actor = requireRole(context.session, financeStaff);
    if (!hasAllLedgers(actor)) return null;
    const [report, meta] = await Promise.all([
      accessibleLedgers(actor).then((ledgers) => buildConsolidatedReport(data, ledgers)),
      resolveLedgerScope(actor, undefined).then(ledgerMeta),
    ]);

    return {
      mosqueName: report.mosqueName,
      range: report.range,
      ledgers: report.ledgers.map(({ transactions: _transactions, ...ledger }) => ledger),
      totals: report.total,
      incomeCount: report.incomeCount,
      expenseCount: report.expenseCount,
      meta,
    };
  });

/** Row count for the export dialog footer when its period or scope differs from the screen. */
export const getReportRowCount = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(reportQuerySchema)
  .handler(async ({ context, data }) => {
    const actor = requireRole(context.session, financeStaff);
    return countReportRows(data, await resolveLedgerScope(actor, data.ledger));
  });
