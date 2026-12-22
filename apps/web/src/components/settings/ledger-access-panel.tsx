import { Link, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ActionButton } from "@/components/action-button";
import { AppDialog, AppDialogFooter } from "@/components/app-dialog";
import { LedgerAccessField } from "@/components/ledgers/ledger-access-field";
import { Panel, PanelHeader } from "@/components/panel";
import { StatusBadge } from "@/components/status-badge";
import { UserAvatar } from "@/components/users/user-display";
import { setLedgerAccess, type LedgerItem, type TreasurerItem } from "@/functions/ledgers";
import { ledgerAccessSchema, type LedgerAccess } from "@/lib/ledgers";

/** "Akses bendahara": which ledgers each treasurer may open. */
export function LedgerAccessPanel({
  ledgers,
  treasurers,
}: {
  ledgers: readonly LedgerItem[];
  treasurers: readonly TreasurerItem[];
}) {
  const [editor, setEditor] = useState<{ target: TreasurerItem | null; key: number }>({
    target: null,
    key: 0,
  });
  // Keeps the content in place while the dialog animates closed.
  const lastTarget = useRef(editor.target);
  if (editor.target) lastTarget.current = editor.target;
  const shown = lastTarget.current;

  return (
    <Panel
      id="akses-bendahara"
      aria-labelledby="ledger-access-title"
      className="scroll-mt-40 gap-5 p-6 lg:scroll-mt-8"
    >
      <PanelHeader title="Akses bendahara" titleId="ledger-access-title" />
      <p className="-mt-3 text-[13px] leading-[23px] text-ink-lead">
        Tentukan buku kas yang dapat dibuka dan dicatat setiap bendahara. Administrator selalu dapat
        membuka semua buku kas.
      </p>

      {treasurers.length > 0 ? (
        <ul
          aria-label="Akses buku kas per bendahara"
          className="flex flex-col divide-y divide-line rounded-lg border border-field"
        >
          {treasurers.map((treasurer) => {
            const names = ledgers.filter((ledger) => treasurer.ledgerIds.includes(ledger.id));
            return (
              <li
                key={treasurer.id}
                className="flex flex-col gap-3.5 p-4 md:flex-row md:items-center md:gap-4"
              >
                <div className="flex min-w-0 items-center gap-[11px] md:w-[240px] md:shrink-0">
                  <UserAvatar id={treasurer.id} name={treasurer.name} />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-[13px] font-semibold text-ink">
                      {treasurer.name}
                    </span>
                    <span className="truncate text-[11px] text-ink-muted">
                      {treasurer.active ? treasurer.email : "Akun nonaktif"}
                    </span>
                  </div>
                </div>
                <ul
                  aria-label={`Buku kas ${treasurer.name}`}
                  className="flex min-w-0 flex-1 flex-wrap gap-1.5"
                >
                  {treasurer.allLedgers ? (
                    <li>
                      <StatusBadge tone="brand">Semua buku kas</StatusBadge>
                    </li>
                  ) : names.length === 0 ? (
                    <li>
                      <StatusBadge tone="expense">Tanpa buku kas</StatusBadge>
                    </li>
                  ) : (
                    names.map((ledger) => (
                      <li key={ledger.id} className="max-w-full">
                        <StatusBadge className="max-w-full whitespace-normal text-ink-body">
                          {ledger.archived ? `${ledger.name} (diarsipkan)` : ledger.name}
                        </StatusBadge>
                      </li>
                    ))
                  )}
                </ul>
                <ActionButton
                  tone="outline"
                  size="sm"
                  className="h-10 md:h-9"
                  aria-label={`Atur akses ${treasurer.name}`}
                  onClick={() =>
                    setEditor((previous) => ({ target: treasurer, key: previous.key + 1 }))
                  }
                >
                  Atur akses
                </ActionButton>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-control px-4 py-8 text-center text-[13px] leading-[23px] text-ink-muted">
          Belum ada bendahara.{" "}
          <Link
            to="/dashboard/pengguna"
            className="rounded font-semibold text-link outline-none hover:underline focus-visible:ring-2 focus-visible:ring-primary-action/40"
          >
            Tambah di halaman Pengguna
          </Link>
        </p>
      )}

      {shown ? (
        <AccessDialog
          key={editor.key}
          open={editor.target !== null}
          onClose={() => setEditor((previous) => ({ ...previous, target: null }))}
          target={shown}
          ledgers={ledgers}
        />
      ) : null}
    </Panel>
  );
}

function AccessDialog({
  open,
  onClose,
  target,
  ledgers,
}: {
  open: boolean;
  onClose: () => void;
  target: TreasurerItem;
  ledgers: readonly LedgerItem[];
}) {
  const router = useRouter();
  const [access, setAccess] = useState<LedgerAccess>({
    all: target.allLedgers,
    ledgerIds: target.ledgerIds,
  });
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function save() {
    const parsed = ledgerAccessSchema.safeParse(access);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setFormError(undefined);
    setPending(true);
    try {
      const { changed } = await setLedgerAccess({
        data: { userId: target.id, access: parsed.data },
      });
      toast.success(changed ? `Akses ${target.name} diperbarui.` : "Tidak ada perubahan.");
      onClose();
      await router.invalidate();
    } catch (cause) {
      setFormError(
        cause instanceof Error && cause.message
          ? cause.message
          : "Akses gagal disimpan. Periksa koneksi Anda, lalu coba lagi.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AppDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title="Atur akses buku kas"
      description={`${target.name} · ${target.email}`}
      className="sm:max-w-[560px]"
      footer={
        <AppDialogFooter>
          <ActionButton tone="outline" onClick={onClose} disabled={pending}>
            Batal
          </ActionButton>
          <ActionButton tone="brand" onClick={save} pending={pending}>
            Simpan akses
          </ActionButton>
        </AppDialogFooter>
      }
    >
      <div className="flex flex-col gap-5">
        <LedgerAccessField
          ledgers={ledgers}
          value={access}
          onChange={(next) => {
            setAccess(next);
            setError(undefined);
          }}
          error={error}
        />
        {formError ? (
          <p
            role="alert"
            className="rounded-lg bg-expense-surface px-3.5 py-3 text-xs leading-5 text-expense"
          >
            {formError}
          </p>
        ) : null}
      </div>
    </AppDialog>
  );
}
