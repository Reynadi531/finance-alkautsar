import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@keuangan-alkautsar/ui/components/dropdown-menu";
import { cn } from "@keuangan-alkautsar/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { Archive, ChevronsUpDown, Layers, NotebookText, Settings2 } from "lucide-react";

import type { LedgerRef } from "@/lib/ledgers";

import { useLedgerView } from "./use-ledger-view";

const COMBINED = "";

const surfaceClassName = "flex w-full items-center gap-3 rounded-lg bg-brand-raised p-3 text-left";
const itemClassName =
  "gap-2.5 rounded-md py-2.5 pr-8 pl-3 text-[13px] text-ink focus:bg-action focus:text-ink [&_svg:not([class*='size-'])]:size-4 [&>svg]:text-ink-muted";

/**
 * Picks the active ledger for every finance page, keeping the current page and its filters.
 * With a single ledger there is nothing to pick, so it only names the ledger.
 */
export function LedgerSwitcher({
  canManage,
  onNavigate,
}: {
  /** Adds a shortcut to the ledger settings (administrators). */
  canManage: boolean;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const { ledgers, active, label, combinedLabel } = useLedgerView();
  if (ledgers.length === 0) return null;

  const summary = (
    <>
      {active ? (
        <NotebookText className="size-5 shrink-0 text-brand-icon" aria-hidden />
      ) : (
        <Layers className="size-5 shrink-0 text-brand-icon" aria-hidden />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[10px] text-brand-muted">
          {active?.archived ? "Buku kas · diarsipkan" : "Buku kas"}
        </span>
        <span className="truncate text-[13px] font-semibold text-white">{label}</span>
      </span>
    </>
  );

  if (ledgers.length === 1 && !canManage) return <div className={surfaceClassName}>{summary}</div>;

  function select(id: string) {
    onNavigate?.();
    void navigate({
      to: ".",
      search: ((previous: Record<string, unknown>) => ({
        ...previous,
        buku: id === COMBINED ? undefined : id,
        // Page numbers and the open add dialog belong to the previous ledger's list.
        page: undefined,
        add: undefined,
      })) as never,
    });
  }

  const open = ledgers.filter((ledger) => !ledger.archived);
  const archived = ledgers.filter((ledger) => ledger.archived);
  const option = (ledger: LedgerRef) => (
    <DropdownMenuRadioItem key={ledger.id} value={ledger.id} closeOnClick className={itemClassName}>
      {ledger.archived ? <Archive aria-hidden /> : <NotebookText aria-hidden />}
      <span className="min-w-0 break-words">{ledger.name}</span>
    </DropdownMenuRadioItem>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Buku kas: ${label}. Ganti buku kas`}
        className={cn(
          surfaceClassName,
          "outline-none hover:bg-white/[0.09] focus-visible:ring-2 focus-visible:ring-white/70",
        )}
      >
        {summary}
        <ChevronsUpDown className="size-4 shrink-0 text-brand-muted" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-60">
        <DropdownMenuRadioGroup value={active?.id ?? COMBINED} onValueChange={select}>
          {ledgers.length > 1 ? (
            <DropdownMenuRadioItem value={COMBINED} closeOnClick className={itemClassName}>
              <Layers aria-hidden />
              {combinedLabel}
            </DropdownMenuRadioItem>
          ) : null}
          {open.map(option)}
          {archived.length > 0 ? (
            <DropdownMenuGroup>
              <DropdownMenuSeparator className="my-1" />
              <DropdownMenuLabel className="px-3 text-[11px]">Diarsipkan</DropdownMenuLabel>
              {archived.map(option)}
            </DropdownMenuGroup>
          ) : null}
        </DropdownMenuRadioGroup>
        {canManage ? (
          <>
            <DropdownMenuSeparator className="my-1" />
            <DropdownMenuItem
              className="gap-2.5 font-semibold text-link"
              onClick={() => {
                onNavigate?.();
                void navigate({ to: "/dashboard/pengaturan", hash: "buku-kas" });
              }}
            >
              <Settings2 aria-hidden />
              Kelola buku kas
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
