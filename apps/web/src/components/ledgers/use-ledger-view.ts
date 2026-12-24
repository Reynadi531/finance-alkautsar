import { getRouteApi } from "@tanstack/react-router";

import type { ReportType } from "@/components/report/report-query";
import { combinedLedgersLabel } from "@/lib/ledgers";

const dashboardRoute = getRouteApi("/_auth/dashboard");

/** The ledgers this user may open and the one picked in the sidebar (`?buku=`). */
export function useLedgerView() {
  const { shell } = dashboardRoute.useRouteContext();
  const requested = dashboardRoute.useSearch({ select: (search) => search.buku });
  const { ledgers, allLedgers } = shell;
  const active =
    ledgers.find((ledger) => ledger.id === requested) ?? (ledgers.length === 1 ? ledgers[0] : null);
  const combinedLabel = combinedLedgersLabel(allLedgers);
  const writable = ledgers.filter((ledger) => !ledger.archived);
  const canConsolidate = allLedgers && ledgers.length > 1;
  const exportTypes: ReportType[] = ["detail"];
  if (canConsolidate) exportTypes.push("consolidated");
  if (allLedgers) exportTypes.push("monthly");

  return {
    ledgers,
    /** Null while several ledgers are combined. */
    active,
    label: active?.name ?? combinedLabel,
    combinedLabel,
    /** Ledgers that accept new transactions. */
    writable,
    /** False on an archived ledger, which is read-only. */
    canRecord: active ? !active.archived : writable.length > 0,
    /** Rows should name their ledger because the view mixes several. */
    showLedgerNames: active === null,
    /** Consolidation covers every ledger, so it needs full access and more than one ledger. */
    canConsolidate,
    /** Reports the export dialog offers. The monthly form needs full access, but one ledger is enough. */
    exportTypes,
  };
}
