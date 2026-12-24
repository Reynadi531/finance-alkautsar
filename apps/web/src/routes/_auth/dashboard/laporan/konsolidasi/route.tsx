import { createFileRoute, Outlet, redirect, useNavigate, useParams } from "@tanstack/react-router";
import { FileDown } from "lucide-react";
import { useState } from "react";
import z from "zod";

import { ActionButton } from "@/components/action-button";
import { useLedgerView } from "@/components/ledgers/use-ledger-view";
import { NoAccessPanel } from "@/components/no-access-panel";
import { PageContainer, PageError } from "@/components/page-layout";
import { PageHeader } from "@/components/page-header";
import { ConsolidationPages } from "@/components/report/consolidation-pages";
import { ExportDialog, type ExportedReport } from "@/components/report/export-dialog";
import { ExportSuccessDialog } from "@/components/report/export-success-dialog";
import {
  CustomRangeFilter,
  MonthFilter,
  RejectedRangeNote,
  UpdatedStamp,
} from "@/components/report/report-filters";
import { reportTypes, resolveReportRange } from "@/components/report/report-query";
import { ReportSkeleton } from "@/components/report/report-skeleton";
import { ReportTabs } from "@/components/report/report-tabs";
import { getConsolidatedReport } from "@/functions/report";
import { isoDateSchema, type DateRange } from "@/lib/date-range";
import { emptyDetailFilters } from "@/lib/ledger-filters";

const searchSchema = z.object({
  from: isoDateSchema.optional().catch(undefined),
  to: isoDateSchema.optional().catch(undefined),
});

/**
 * Consolidated statement: a summary page and one page per ledger with its transactions. This
 * layout holds what they share: the period, the page switcher and the export.
 */
export const Route = createFileRoute("/_auth/dashboard/laporan/konsolidasi")({
  validateSearch: searchSchema,
  // Picking one ledger in the sidebar leaves the consolidation for that ledger's own report.
  beforeLoad: ({ search }) => {
    if (search.buku) {
      throw redirect({
        to: "/dashboard/laporan",
        search: { buku: search.buku, from: search.from, to: search.to },
      });
    }
  },
  loaderDeps: ({ search }) => {
    const { from, to } = resolveReportRange(search);
    return { from, to };
  },
  loader: ({ deps }) => getConsolidatedReport({ data: deps }),
  head: () => ({ meta: [{ title: "Laporan konsolidasi · ruangmasjid" }] }),
  component: ConsolidationLayout,
  pendingComponent: ReportSkeleton,
  errorComponent: () => (
    <PageError
      title="Laporan konsolidasi gagal dimuat"
      message="Data laporan tidak dapat diambil. Periksa koneksi Anda, lalu coba lagi."
    />
  ),
});

function ConsolidationLayout() {
  const report = Route.useLoaderData();
  if (!report) {
    return (
      <NoAccessPanel
        title="Laporan konsolidasi"
        message="Laporan ini hanya untuk pengguna dengan akses ke semua buku kas."
      />
    );
  }
  return <Consolidation report={report} />;
}

function Consolidation({
  report,
}: {
  report: NonNullable<Awaited<ReturnType<typeof getConsolidatedReport>>>;
}) {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const ledgerId = useParams({ strict: false, select: (params) => params.ledgerId });
  const { combinedLabel, canConsolidate } = useLedgerView();
  const [exportOpen, setExportOpen] = useState(false);
  const [exported, setExported] = useState<ExportedReport | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);
  const { range } = report;
  const ledger = report.ledgers.find((row) => row.id === ledgerId);

  const setRange = ({ from, to }: DateRange) =>
    // "." stays on the open page (summary or ledger) and starts it at its first row.
    navigate({ to: ".", search: { from, to } });

  return (
    <PageContainer>
      <PageHeader
        breadcrumbs={[
          combinedLabel,
          "Laporan kas",
          "Konsolidasi",
          ...(ledger ? [ledger.name] : []),
        ]}
        title="Laporan konsolidasi"
        description="Ringkasan semua buku kas dan rincian transaksi setiap buku kas."
        action={
          <ActionButton
            tone="brand"
            onClick={() => setExportOpen(true)}
            className="w-full sm:w-auto sm:min-w-[168px]"
          >
            <FileDown aria-hidden />
            Ekspor laporan
          </ActionButton>
        }
      />

      {canConsolidate ? <ReportTabs from={search.from} to={search.to} /> : null}

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Periode laporan"
            className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
          >
            <MonthFilter range={range} bounds={report.meta} onChange={setRange} />
            <CustomRangeFilter range={range} onChange={setRange} />
          </div>
          <UpdatedStamp updatedAt={report.meta.updatedAt} />
        </div>
        {resolveReportRange(search).rejected ? <RejectedRangeNote /> : null}
      </div>

      <ConsolidationPages ledgers={report.ledgers} range={range} />

      <Outlet />

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        mosqueName={report.mosqueName}
        ledgerLabel={combinedLabel}
        availableTypes={reportTypes}
        initialType="consolidated"
        initialQuery={{ ...range, kind: "all", q: "", filters: emptyDetailFilters }}
        initialCount={report.incomeCount + report.expenseCount}
        filterSummary=""
        onExported={(file) => {
          setExported(file);
          setExportOpen(false);
          setSuccessOpen(true);
        }}
      />
      <ExportSuccessDialog
        open={successOpen}
        report={exported}
        mosqueName={report.mosqueName}
        onClose={() => setSuccessOpen(false)}
      />
    </PageContainer>
  );
}
