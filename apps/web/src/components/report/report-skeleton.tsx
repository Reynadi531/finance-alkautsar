import { Skeleton } from "@keuangan-alkautsar/ui/components/skeleton";

import { PageContainer } from "@/components/page-layout";

/** Loading state shared by both Laporan Kas tabs. */
export function ReportSkeleton() {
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
