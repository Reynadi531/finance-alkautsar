import { cn } from "@keuangan-alkautsar/ui/lib/utils";
import { Link, useNavigate, useParams } from "@tanstack/react-router";

import { AppSelect } from "@/components/app-select";
import type { DateRange } from "@/lib/date-range";
import type { LedgerRef } from "@/lib/ledgers";

const SUMMARY = "summary";
const summaryLabel = "Ringkasan";

const itemClassName = cn(
  "inline-flex min-h-10 max-w-full items-center rounded-lg border border-control bg-white px-4 py-2 text-[13px] text-ink-body outline-none hover:bg-muted-surface",
  "focus-visible:ring-2 focus-visible:ring-primary-action/30",
  "data-[status=active]:border-primary-action data-[status=active]:bg-action data-[status=active]:font-semibold data-[status=active]:text-ink-strong",
);

/** Pages of the consolidated statement: the summary, then one per ledger. A select on phones. */
export function ConsolidationPages({
  ledgers,
  range: { from, to },
}: {
  ledgers: readonly LedgerRef[];
  range: DateRange;
}) {
  const navigate = useNavigate();
  const ledgerId = useParams({ strict: false, select: (params) => params.ledgerId });
  const linkProps = { search: { from, to }, className: itemClassName } as const;
  const name = (ledger: LedgerRef) =>
    ledger.archived ? `${ledger.name} (diarsipkan)` : ledger.name;

  return (
    <>
      <nav aria-label="Halaman laporan konsolidasi" className="hidden flex-wrap gap-2 sm:flex">
        <Link
          to="/dashboard/laporan/konsolidasi"
          activeOptions={{ exact: true, includeSearch: false }}
          {...linkProps}
        >
          {summaryLabel}
        </Link>
        {ledgers.map((ledger) => (
          <Link
            key={ledger.id}
            to="/dashboard/laporan/konsolidasi/$ledgerId"
            params={{ ledgerId: ledger.id }}
            activeOptions={{ includeSearch: false }}
            {...linkProps}
          >
            {name(ledger)}
          </Link>
        ))}
      </nav>
      <AppSelect
        variant="filter"
        aria-label="Halaman laporan konsolidasi"
        className="w-full sm:hidden"
        value={ledgerId ?? SUMMARY}
        options={[
          { value: SUMMARY, label: summaryLabel },
          ...ledgers.map((ledger) => ({ value: ledger.id, label: name(ledger) })),
        ]}
        onValueChange={(value) =>
          value === SUMMARY
            ? navigate({ to: "/dashboard/laporan/konsolidasi", search: { from, to } })
            : navigate({
                to: "/dashboard/laporan/konsolidasi/$ledgerId",
                params: { ledgerId: value },
                search: { from, to },
              })
        }
      />
    </>
  );
}
