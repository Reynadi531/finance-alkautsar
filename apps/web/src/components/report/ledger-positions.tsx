import { cn } from "@keuangan-alkautsar/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import { DataTable, Td, Th, Tr } from "@/components/data-table";
import { Panel, PanelHeader } from "@/components/panel";
import { EntryCard } from "@/components/report/ledger-table";
import type { DateRange } from "@/lib/date-range";
import type { LedgerRef } from "@/lib/ledgers";
import { formatRupiah } from "@/lib/money";

type Position = { opening: number; income: number; expense: number; closing: number };

const columns = [
  { key: "opening", label: "Saldo awal", className: "" },
  { key: "income", label: "Pemasukan", className: "text-income" },
  { key: "expense", label: "Pengeluaran", className: "text-expense" },
  { key: "closing", label: "Saldo akhir", className: "font-semibold" },
] as const satisfies readonly { key: keyof Position; label: string; className: string }[];

/**
 * "Posisi per buku kas": the summary of each ledger's cash report and their total. A ledger's
 * name opens its page with every transaction.
 */
export function LedgerPositions({
  range,
  ledgers,
  total,
}: {
  range: DateRange;
  ledgers: readonly (LedgerRef & Position)[];
  total: Position;
}) {
  const name = (ledger: LedgerRef) => (
    <>
      <Link
        to="/dashboard/laporan/konsolidasi/$ledgerId"
        params={{ ledgerId: ledger.id }}
        search={{ from: range.from, to: range.to }}
        className="rounded-sm font-semibold break-words text-link outline-none hover:underline focus-visible:ring-2 focus-visible:ring-primary-action/30"
      >
        {ledger.name}
      </Link>
      {ledger.archived ? <span className="text-ink-muted"> (diarsipkan)</span> : null}
    </>
  );
  const lines = (position: Position) =>
    columns.map(({ key, label, className }) => ({
      label,
      value: formatRupiah(position[key]),
      className,
    }));

  return (
    <Panel aria-labelledby="positions-title" className="gap-5 p-6">
      <PanelHeader
        titleId="positions-title"
        title="Posisi per buku kas"
        description="Pilih buku kas untuk melihat rincian transaksinya"
        action={
          <p className="shrink-0 pt-1.5 text-[11px] text-ink-muted">{ledgers.length} buku kas</p>
        }
      />

      <div className="hidden sm:block">
        <DataTable aria-describedby="positions-title">
          <thead>
            <tr>
              <Th className="w-[32%]">Buku kas</Th>
              {columns.map(({ key, label }) => (
                <Th key={key} className="text-right">
                  {label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ledgers.map((ledger) => (
              <Tr key={ledger.id}>
                <Td className="text-xs text-ink">{name(ledger)}</Td>
                {columns.map(({ key, className }) => (
                  <Td
                    key={key}
                    className={cn(
                      "text-right text-xs whitespace-nowrap text-ink tabular-nums",
                      className,
                    )}
                  >
                    {formatRupiah(ledger[key])}
                  </Td>
                ))}
              </Tr>
            ))}
            <Tr className="bg-empty-surface">
              <Td className="text-xs font-semibold text-ink">Total konsolidasi</Td>
              {columns.map(({ key, className }) => (
                <Td
                  key={key}
                  className={cn(
                    "text-right text-xs font-semibold whitespace-nowrap text-ink tabular-nums",
                    className,
                  )}
                >
                  {formatRupiah(total[key])}
                </Td>
              ))}
            </Tr>
          </tbody>
        </DataTable>
      </div>

      <ul aria-labelledby="positions-title" className="flex flex-col gap-3 sm:hidden">
        {ledgers.map((ledger) => (
          <EntryCard key={ledger.id} title={name(ledger)} lines={lines(ledger)} />
        ))}
        <EntryCard tinted title="Total konsolidasi" lines={lines(total)} />
      </ul>
    </Panel>
  );
}
