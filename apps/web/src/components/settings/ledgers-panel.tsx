import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@keuangan-alkautsar/ui/components/dropdown-menu";
import { cn } from "@keuangan-alkautsar/ui/lib/utils";
import { useRouter } from "@tanstack/react-router";
import {
  Archive,
  ArchiveRestore,
  Ellipsis,
  NotebookText,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ActionButton } from "@/components/action-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Panel, PanelHeader } from "@/components/panel";
import { LedgerDialog } from "@/components/settings/ledger-dialog";
import { StatusBadge } from "@/components/status-badge";
import {
  deleteLedger,
  setLedgerArchived,
  type LedgerItem,
  type TreasurerItem,
} from "@/functions/ledgers";
import { formatRupiah } from "@/lib/money";

type LedgerAction = "archive" | "restore" | "delete";

const confirmCopy = {
  archive: {
    title: "Arsipkan buku kas?",
    confirm: "Arsipkan",
    done: "diarsipkan",
    body: "ditutup: transaksinya tetap bisa dilihat dan dihitung dalam saldo serta laporan, tetapi tidak bisa ditambah atau diubah. Anda dapat memulihkannya kapan saja.",
  },
  restore: {
    title: "Pulihkan buku kas?",
    confirm: "Pulihkan",
    done: "dipulihkan",
    body: "dibuka kembali dan dapat dipakai untuk mencatat transaksi.",
  },
  delete: {
    title: "Hapus buku kas?",
    confirm: "Hapus buku kas",
    done: "dihapus",
    body: "dihapus permanen, termasuk dari akses bendahara. Buku kas ini belum pernah dipakai untuk transaksi.",
  },
} as const;

/** "Buku kas": every ledger with its balance, plus add, edit, archive and delete. */
export function LedgersPanel({
  ledgers,
  treasurers,
}: {
  ledgers: readonly LedgerItem[];
  treasurers: readonly TreasurerItem[];
}) {
  const router = useRouter();
  const [editor, setEditor] = useState<{ open: boolean; ledger: LedgerItem | null; key: number }>({
    open: false,
    ledger: null,
    key: 0,
  });
  const [confirming, setConfirming] = useState<{
    action: LedgerAction;
    ledger: LedgerItem;
  } | null>(null);
  const [pending, setPending] = useState(false);
  // Keep the confirm copy stable while the dialog animates closed.
  const lastConfirming = useRef(confirming);
  if (confirming) lastConfirming.current = confirming;
  const shown = lastConfirming.current;

  const openEditor = (ledger: LedgerItem | null) =>
    setEditor((previous) => ({ open: true, ledger, key: previous.key + 1 }));

  async function apply() {
    if (!confirming) return;
    const { action, ledger } = confirming;
    setPending(true);
    try {
      const result =
        action === "delete"
          ? await deleteLedger({ data: { id: ledger.id } })
          : await setLedgerArchived({ data: { id: ledger.id, archived: action === "archive" } });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`Buku kas “${ledger.name}” ${confirmCopy[action].done}.`);
      await router.invalidate();
    } catch (error) {
      toast.error(
        error instanceof Error && error.message ? error.message : "Buku kas gagal diperbarui.",
      );
    } finally {
      setPending(false);
      setConfirming(null);
    }
  }

  const activeCount = ledgers.filter((ledger) => !ledger.archived).length;

  return (
    <Panel
      id="buku-kas"
      aria-labelledby="ledgers-title"
      className="scroll-mt-40 gap-5 p-6 lg:scroll-mt-8"
    >
      <PanelHeader
        title="Buku kas"
        titleId="ledgers-title"
        action={
          <ActionButton tone="brand" size="sm" className="h-10" onClick={() => openEditor(null)}>
            <Plus aria-hidden />
            Tambah buku kas
          </ActionButton>
        }
      />
      <p className="-mt-2 text-[13px] leading-[23px] text-ink-lead">
        Pisahkan pencatatan per dana atau kegiatan. Setiap buku kas punya transaksi, saldo, dan
        laporannya sendiri; tipe transaksi dipakai bersama.
      </p>

      {ledgers.length > 0 ? (
        <ul
          aria-label="Daftar buku kas"
          className="flex flex-col divide-y divide-line rounded-lg border border-field"
        >
          {ledgers.map((ledger) => (
            <li
              key={ledger.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
            >
              <div className="col-start-1 row-start-1 flex min-w-0 items-start gap-3">
                <NotebookText
                  className={cn(
                    "mt-px size-5 shrink-0",
                    ledger.archived ? "text-ink-subtle" : "text-ink-strong",
                  )}
                  aria-hidden
                />
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] leading-5 font-semibold break-words text-ink">
                      {ledger.name}
                    </span>
                    {ledger.archived ? <StatusBadge>Diarsipkan</StatusBadge> : null}
                  </div>
                  {ledger.note ? (
                    <p className="text-xs leading-5 break-words text-ink-body">{ledger.note}</p>
                  ) : null}
                </div>
              </div>
              <div className="col-span-2 row-start-2 flex items-baseline justify-between gap-3 pl-8 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:flex-col sm:items-end sm:gap-1 sm:pl-0">
                <span className="text-[13px] font-semibold whitespace-nowrap text-ink tabular-nums">
                  {formatRupiah(ledger.balance)}
                </span>
                <span className="text-[11px] whitespace-nowrap text-ink-muted">
                  {ledger.transactionCount} transaksi
                </span>
              </div>
              <LedgerActions
                ledger={ledger}
                isLastActive={!ledger.archived && activeCount === 1}
                onEdit={() => openEditor(ledger)}
                onAction={(action) => setConfirming({ action, ledger })}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-control px-4 py-8 text-center text-[13px] text-ink-muted">
          Belum ada buku kas. Tambahkan satu untuk mulai mencatat transaksi.
        </p>
      )}

      <LedgerDialog
        key={editor.key}
        open={editor.open}
        onOpenChange={(open) => setEditor((previous) => ({ ...previous, open }))}
        ledger={editor.ledger}
        treasurers={treasurers}
      />

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirming(null);
        }}
        tone={shown?.action === "delete" ? "expense" : "brand"}
        title={shown ? confirmCopy[shown.action].title : ""}
        description={
          shown ? (
            <>
              <strong className="text-ink">{shown.ledger.name}</strong> akan{" "}
              {confirmCopy[shown.action].body}
            </>
          ) : (
            ""
          )
        }
        confirmLabel={shown ? confirmCopy[shown.action].confirm : ""}
        onConfirm={apply}
        pending={pending}
      />
    </Panel>
  );
}

function LedgerActions({
  ledger,
  isLastActive,
  onEdit,
  onAction,
}: {
  ledger: LedgerItem;
  /** The only active ledger can be renamed but not archived or deleted. */
  isLastActive: boolean;
  onEdit: () => void;
  onAction: (action: LedgerAction) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Aksi untuk ${ledger.name}`}
        className="col-start-2 row-start-1 flex size-10 items-center justify-center rounded-lg text-ink outline-none hover:bg-muted-surface focus-visible:ring-2 focus-visible:ring-primary-action/30 data-popup-open:bg-muted-surface sm:col-start-3"
      >
        <Ellipsis className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={onEdit}>
          <Pencil aria-hidden />
          Ubah
        </DropdownMenuItem>
        {ledger.archived ? (
          <DropdownMenuItem onClick={() => onAction("restore")}>
            <ArchiveRestore aria-hidden />
            Pulihkan
          </DropdownMenuItem>
        ) : isLastActive ? null : (
          <DropdownMenuItem onClick={() => onAction("archive")}>
            <Archive aria-hidden />
            Arsipkan
          </DropdownMenuItem>
        )}
        {ledger.deletable && !isLastActive ? (
          <>
            <DropdownMenuSeparator className="my-1" />
            <DropdownMenuItem variant="destructive" onClick={() => onAction("delete")}>
              <Trash2 aria-hidden />
              Hapus
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
