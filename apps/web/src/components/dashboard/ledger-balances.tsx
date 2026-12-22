import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";

import { Panel, PanelHeader } from "@/components/panel";
import { formatRupiah } from "@/lib/money";

/** "Saldo per buku kas": how the combined closing balance splits; each row opens its ledger. */
export function LedgerBalances({
  balances,
}: {
  balances: readonly { id: string; name: string; archived: boolean; balance: number }[];
}) {
  return (
    <Panel aria-labelledby="ledger-balances-title" className="gap-5">
      <PanelHeader titleId="ledger-balances-title" title="Saldo per buku kas" />
      <ul className="flex flex-col border-t border-line">
        {balances.map((ledger) => (
          <li key={ledger.id} className="border-b border-line last:border-b-0">
            <Link
              to="/dashboard"
              search={(previous) => ({ ...previous, buku: ledger.id })}
              className="-mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2 py-3 text-[13px] text-ink-body outline-none hover:bg-muted-surface focus-visible:ring-2 focus-visible:ring-primary-action/40"
            >
              <span className="min-w-0 flex-1 break-words">
                {ledger.name}
                {ledger.archived ? <span className="text-ink-muted"> (diarsipkan)</span> : null}
              </span>
              <span className="font-semibold whitespace-nowrap text-ink tabular-nums">
                {formatRupiah(ledger.balance)}
              </span>
              <ChevronRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
