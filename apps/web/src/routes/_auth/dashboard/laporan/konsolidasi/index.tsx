import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { InfoNote } from "@/components/info-note";
import { LedgerPositions } from "@/components/report/ledger-positions";
import { ReportSummary } from "@/components/report/report-summary";

const layoutRoute = getRouteApi("/_auth/dashboard/laporan/konsolidasi");

export const Route = createFileRoute("/_auth/dashboard/laporan/konsolidasi/")({
  component: ConsolidationSummary,
});

/** "Ringkasan": combined totals and the position of each ledger. */
function ConsolidationSummary() {
  const report = layoutRoute.useLoaderData();
  if (!report) return null;
  const { range, totals } = report;

  return (
    <>
      <ReportSummary
        from={range.from}
        openingBalance={totals.opening}
        income={totals.income}
        expense={totals.expense}
        incomeCount={report.incomeCount}
        expenseCount={report.expenseCount}
        closingBalance={totals.closing}
      />
      <LedgerPositions range={range} ledgers={report.ledgers} total={totals} />
      <InfoNote className="items-start gap-3 border border-line p-4 text-xs leading-5 [&>svg]:size-[18px]">
        Buku kas yang diarsipkan ikut dihitung. Pemindahan dana antarbuku yang dicatat sebagai
        pengeluaran dan pemasukan menambah kedua total, tetapi tidak mengubah saldo akhir.
      </InfoNote>
    </>
  );
}
