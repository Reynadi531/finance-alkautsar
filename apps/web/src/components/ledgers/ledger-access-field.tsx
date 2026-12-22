import { cn } from "@keuangan-alkautsar/ui/lib/utils";
import { useId } from "react";

import { errorId } from "@/components/form-field";
import type { LedgerAccess, LedgerRef } from "@/lib/ledgers";

const modes = [
  {
    all: true,
    label: "Semua buku kas",
    detail: "Termasuk buku kas yang ditambahkan nanti",
  },
  {
    all: false,
    label: "Buku kas tertentu",
    detail: "Hanya buku kas yang dipilih di bawah",
  },
] as const;

/** Chooses what a treasurer may open: every ledger, or a checklist of them. */
export function LedgerAccessField({
  ledgers,
  value,
  onChange,
  error,
}: {
  ledgers: readonly LedgerRef[];
  value: LedgerAccess;
  onChange: (value: LedgerAccess) => void;
  error?: string;
}) {
  const id = useId();

  function toggle(ledgerId: string, checked: boolean) {
    onChange({
      all: false,
      ledgerIds: checked
        ? [...value.ledgerIds, ledgerId]
        : value.ledgerIds.filter((item) => item !== ledgerId),
    });
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-[9px] text-xs font-semibold text-ink">Akses buku kas</legend>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {modes.map((mode) => {
          const checked = value.all === mode.all;
          return (
            <label
              key={mode.label}
              className={cn(
                "flex cursor-pointer items-start gap-2.5 rounded-lg border p-3.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-action/30",
                checked
                  ? "border-primary-action bg-action"
                  : "border-field bg-white hover:bg-muted-surface",
              )}
            >
              <input
                type="radio"
                name={`${id}-mode`}
                checked={checked}
                onChange={() => onChange({ ...value, all: mode.all })}
                className="mt-px size-4 shrink-0 cursor-pointer accent-primary-action outline-none"
              />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-[13px] leading-[18px] font-semibold text-ink">
                  {mode.label}
                </span>
                <span className="text-[11px] leading-[17px] text-ink-label">{mode.detail}</span>
              </span>
            </label>
          );
        })}
      </div>

      {value.all ? null : (
        <ul
          aria-label="Buku kas yang dapat diakses"
          className={cn(
            "flex max-h-60 flex-col divide-y divide-line overflow-y-auto rounded-lg border",
            error ? "border-expense" : "border-field",
          )}
        >
          {ledgers.map((ledger, index) => (
            <li key={ledger.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3.5 py-2.5 text-[13px] text-ink hover:bg-muted-surface">
                <input
                  type="checkbox"
                  checked={value.ledgerIds.includes(ledger.id)}
                  onChange={(event) => toggle(ledger.id, event.target.checked)}
                  aria-invalid={error && index === 0 ? true : undefined}
                  aria-describedby={error ? errorId(id) : undefined}
                  className="size-[17px] shrink-0 cursor-pointer rounded-[3px] accent-primary-action"
                />
                <span className="min-w-0 flex-1 break-words">{ledger.name}</span>
                {ledger.archived ? (
                  <span className="shrink-0 text-[11px] text-ink-muted">Diarsipkan</span>
                ) : null}
              </label>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p id={errorId(id)} role="alert" className="text-xs text-expense">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
