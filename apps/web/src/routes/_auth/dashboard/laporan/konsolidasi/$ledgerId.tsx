import { Skeleton } from "@keuangan-alkautsar/ui/components/skeleton";
import { createFileRoute } from "@tanstack/react-router";
import z from "zod";

import { InfoNote } from "@/components/info-note";
import { LedgerTable } from "@/components/report/ledger-table";
import { resolveReportRange } from "@/components/report/report-query";
import { ReportSummary } from "@/components/report/report-summary";
import { getCashReport } from "@/functions/report";
import { emptyDetailFilters } from "@/lib/ledger-filters";
import { pageParam } from "@/lib/pagination";

export const Route = createFileRoute("/_auth/dashboard/laporan/konsolidasi/$ledgerId")({
  // The period (`from`/`to`) is validated by the layout route.
  validateSearch: z.object({ page: pageParam }),
  loaderDeps: ({ search }) => {
    const { from, to } = resolveReportRange(search);
    return { from, to, page: search.page ?? 1 };
  },
  loader: ({ params, deps }) =>
    getCashReport({
      data: {
        ...deps,
        ledger: params.ledgerId,
        kind: "all",
        q: "",
        filters: emptyDetailFilters,
      },
    }),
  head: ({ loaderData }) => ({
    meta: [{ title: `Konsolidasi ${loaderData?.ledgerLabel ?? "buku kas"} · ruangmasjid` }],
  }),
  component: LedgerBreakdown,
  pendingComponent: () => <Skeleton className="h-[472px] rounded-[10px] bg-white" />,
  errorComponent: () => (
    <InfoNote className="p-4 text-[13px]">
      Rincian buku kas gagal dimuat. Buku kas mungkin sudah dihapus; pilih halaman lain di atas atau
      muat ulang.
    </InfoNote>
  ),
});

/** One ledger's page of the consolidated statement: its debits, credits and running balance. */
function LedgerBreakdown() {
  const report = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const { query } = report;

  return (
    <>
      <ReportSummary
        from={query.from}
        openingBalance={report.openingBalance}
        income={report.income}
        expense={report.expense}
        incomeCount={report.incomeCount}
        expenseCount={report.expenseCount}
        closingBalance={report.closingBalance}
      />
      <LedgerTable
        title={`Rincian transaksi ${report.ledgerLabel}`}
        breakdown
        kind="all"
        showLedgerNames={false}
        from={query.from}
        to={query.to}
        rows={report.rows}
        total={report.total}
        page={report.page}
        pageSize={report.pageSize}
        openingBalance={report.openingBalance}
        carriedBalance={report.carriedBalance}
        closingBalance={report.closingBalance}
        shownIncome={report.shownIncome}
        shownExpense={report.shownExpense}
        onPageChange={(page) =>
          navigate({ search: (prev) => ({ ...prev, page: page === 1 ? undefined : page }) })
        }
      />
    </>
  );
}
