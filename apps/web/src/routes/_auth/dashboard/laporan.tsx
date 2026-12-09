import { Skeleton } from "@keuangan-alkautsar/ui/components/skeleton";
import { createFileRoute } from "@tanstack/react-router";
import { FileDown } from "lucide-react";
import { useState } from "react";
import z from "zod";

import { ActionButton } from "@/components/action-button";
import { ActiveFilterChips, DetailFilterButton } from "@/components/detail-filter";
import { InfoNote } from "@/components/info-note";
import { PageContainer, PageError } from "@/components/page-layout";
import { PageHeader } from "@/components/page-header";
import { ExportDialog, type ExportedReport } from "@/components/report/export-dialog";
import { ExportSuccessDialog } from "@/components/report/export-success-dialog";
import { LedgerTable } from "@/components/report/ledger-table";
import {
  CustomRangeFilter,
  KindFilter,
  MonthFilter,
  UpdatedStamp,
} from "@/components/report/report-filters";
import {
  invalidRangeMessage,
  isReportFiltered,
  reportKinds,
  type ReportFilters,
  type ReportKind,
} from "@/components/report/report-query";
import { ReportSummary } from "@/components/report/report-summary";
import { SearchInput } from "@/components/search-input";
import { getCashReport } from "@/functions/report";
import { bookLabels, resolveBook } from "@/lib/books";
import { currentMonthRange, isoDateSchema, type DateRange } from "@/lib/date-range";
import {
  detailFilterSearchShape,
  detailFiltersFromSearch,
  detailFiltersToSearch,
} from "@/lib/ledger-filters";
import { formatRupiah } from "@/lib/money";
import { pageParam } from "@/lib/pagination";

const { from: _from, to: _to, ...filterShape } = detailFilterSearchShape;

const searchSchema = z.object({
  from: isoDateSchema.optional().catch(undefined),
  to: isoDateSchema.optional().catch(undefined),
  kind: z.enum(reportKinds).optional().catch(undefined),
  q: z.string().trim().max(100).optional().catch(undefined),
  ...filterShape,
  page: pageParam,
});

type ReportSearch = z.infer<typeof searchSchema>;

/** Detailed filter from the URL; `from`/`to` there are the report period, not a filter. */
function resolveFilters(search: ReportSearch): ReportFilters {
  const {
    from: _f,
    to: _t,
    ...filters
  } = detailFiltersFromSearch({
    ...search,
    from: undefined,
    to: undefined,
  });
  return filters;
}

/** A range from the URL, or the current month; a reversed range is rejected (flagged). */
function resolveRange(search: ReportSearch): DateRange & { rejected: boolean } {
  if (search.from && search.to) {
    if (search.from <= search.to) return { from: search.from, to: search.to, rejected: false };
    return { ...currentMonthRange(), rejected: true };
  }
  return { ...currentMonthRange(), rejected: false };
}

export const Route = createFileRoute("/_auth/dashboard/laporan")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => {
    const { rejected: _rejected, ...range } = resolveRange(search);
    return {
      book: resolveBook(search),
      ...range,
      kind: search.kind ?? ("all" as ReportKind),
      q: search.q ?? "",
      filters: resolveFilters(search),
      page: search.page ?? 1,
    };
  },
  loader: ({ deps }) => getCashReport({ data: deps }),
  head: () => ({ meta: [{ title: "Laporan kas · ruangmasjid" }] }),
  component: CashReportPage,
  pendingComponent: CashReportSkeleton,
  errorComponent: () => (
    <PageError
      title="Laporan kas gagal dimuat"
      message="Data laporan tidak dapat diambil. Periksa koneksi Anda, lalu coba lagi."
    />
  ),
});

function CashReportPage() {
  const report = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [exportOpen, setExportOpen] = useState(false);
  const [exported, setExported] = useState<ExportedReport | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);
  const rejected = resolveRange(search).rejected;
  const { query } = report;

  const setRange = ({ from, to }: DateRange) =>
    navigate({ search: (prev) => ({ ...prev, from, to, page: undefined }) });

  const setFilters = (filters: ReportFilters) => {
    const { from: _f, to: _t, ...params } = detailFiltersToSearch(filters);
    navigate({ search: (prev) => ({ ...prev, ...params, page: undefined }) });
  };
  const filtered = isReportFiltered(query);

  return (
    <PageContainer>
      <PageHeader
        breadcrumbs={[bookLabels[query.book], "Laporan kas"]}
        title="Laporan kas"
        description="Pantau arus dana dan unduh laporan keuangan masjid."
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

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Filter laporan"
            className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
          >
            <MonthFilter range={query} bounds={report.meta} onChange={setRange} />
            <CustomRangeFilter range={query} onChange={setRange} />
            <KindFilter
              value={query.kind}
              onChange={(kind) =>
                navigate({
                  search: (prev) => ({
                    ...prev,
                    kind: kind === "all" ? undefined : kind,
                    page: undefined,
                  }),
                })
              }
            />
          </div>
          <UpdatedStamp updatedAt={report.meta.updatedAt} />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchInput
            value={query.q}
            onSearch={(value) =>
              navigate({
                search: (prev) => ({ ...prev, q: value.trim() || undefined, page: undefined }),
              })
            }
            placeholder="Cari keterangan, tipe, penerima, atau referensi…"
            aria-label="Cari transaksi di laporan"
            className="w-full sm:flex-1"
          />
          <DetailFilterButton
            value={query.filters}
            categories={report.categories}
            onApply={setFilters}
          />
        </div>
        <ActiveFilterChips
          value={query.filters}
          categories={report.categories}
          total={report.total}
          summary={`Masuk ${formatRupiah(report.shownIncome)} · Keluar ${formatRupiah(report.shownExpense)}`}
          onChange={setFilters}
        />
        {rejected ? (
          <p
            role="alert"
            className="rounded-lg bg-expense-surface px-4 py-3 text-[13px] text-expense"
          >
            Rentang tanggal di tautan ditolak: {invalidRangeMessage.toLowerCase()} Laporan
            menampilkan bulan ini.
          </p>
        ) : null}
      </div>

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
        kind={query.kind}
        filtered={filtered}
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

      <InfoNote className="items-start gap-3 border border-line p-4 text-xs leading-5 [&>svg]:size-[18px]">
        Saldo akhir dihitung dari saldo awal ditambah pemasukan, dikurangi pengeluaran. Laporan ini
        hanya mencakup transaksi yang tercatat.
      </InfoNote>

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        mosqueName={report.mosqueName}
        initialQuery={query}
        initialCount={report.total}
        filterSummary={report.filterSummary}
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

function CashReportSkeleton() {
  return (
    <PageContainer aria-busy="true" aria-label="Memuat laporan kas">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-48 rounded-lg bg-white" />
        <Skeleton className="h-5 w-80 max-w-full rounded-lg bg-white" />
        <Skeleton className="h-12 w-full rounded-lg bg-white sm:w-[168px]" />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-12 w-full rounded-lg bg-white sm:w-[154px]" />
        <Skeleton className="h-12 w-full rounded-lg bg-white sm:w-[161px]" />
        <Skeleton className="h-12 w-full rounded-lg bg-white sm:w-[175px]" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-[124px] rounded-[10px] bg-white" />
        ))}
      </div>
      <Skeleton className="h-[472px] rounded-[10px] bg-white" />
    </PageContainer>
  );
}
