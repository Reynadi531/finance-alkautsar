import { useForm } from "@tanstack/react-form";
import { useRouter } from "@tanstack/react-router";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";

import { ActionButton } from "@/components/action-button";
import { AppDialog, AppDialogFooter } from "@/components/app-dialog";
import {
  fieldControlClassName,
  firstError,
  FormField,
  invalidProps,
} from "@/components/form-field";
import { saveLedger, type LedgerItem, type TreasurerItem } from "@/functions/ledgers";
import { ledgerFormSchema } from "@/lib/ledgers";

/**
 * Adds a ledger or edits its name and note. Adding also offers the treasurers who only have
 * access to some ledgers. Mount with a new `key` per record to reset it.
 */
export function LedgerDialog({
  open,
  onOpenChange,
  ledger,
  treasurers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Ledger being edited; null adds a new one. */
  ledger: LedgerItem | null;
  treasurers: readonly TreasurerItem[];
}) {
  const router = useRouter();
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [nameTaken, setNameTaken] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [assigned, setAssigned] = useState<string[]>([]);

  const focusFirstInvalid = () =>
    setTimeout(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());

  const form = useForm({
    defaultValues: { name: ledger?.name ?? "", note: ledger?.note ?? "" },
    validators: { onSubmit: ledgerFormSchema },
    onSubmitInvalid: focusFirstInvalid,
    onSubmit: async ({ value }) => {
      setFormError(undefined);
      try {
        const result = await saveLedger({
          data: { ...value, id: ledger?.id, treasurerIds: ledger ? [] : assigned },
        });
        if (!result.ok) {
          if (result.field === "name") {
            setNameTaken(result.message);
            focusFirstInvalid();
          } else {
            setFormError(result.message);
          }
          return;
        }
        toast.success(
          ledger
            ? `Buku kas “${value.name.trim()}” diperbarui.`
            : `Buku kas “${value.name.trim()}” ditambahkan.`,
        );
        onOpenChange(false);
        await router.invalidate();
      } catch (error) {
        setFormError(
          error instanceof Error && error.message
            ? error.message
            : "Buku kas gagal disimpan. Periksa koneksi Anda, lalu coba lagi.",
        );
      }
    },
  });

  const restricted = treasurers.filter((treasurer) => !treasurer.allLedgers && treasurer.active);

  return (
    <AppDialog
      open={open}
      onOpenChange={onOpenChange}
      title={ledger ? "Ubah buku kas" : "Tambah buku kas"}
      description={
        ledger
          ? "Nama baru langsung tampil di transaksi dan laporan buku kas ini."
          : "Buku kas baru dimulai dengan saldo nol."
      }
      className="sm:max-w-[560px]"
      footer={
        <AppDialogFooter note="* Wajib diisi">
          <ActionButton tone="outline" onClick={() => onOpenChange(false)}>
            Batal
          </ActionButton>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(submitting) => (
              <ActionButton tone="brand" type="submit" form={formId} pending={submitting}>
                {ledger ? "Simpan perubahan" : "Tambah buku kas"}
              </ActionButton>
            )}
          </form.Subscribe>
        </AppDialogFooter>
      }
    >
      <form
        id={formId}
        ref={formRef}
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <form.Field name="name">
          {(field) => {
            const id = `${formId}-name`;
            const error = firstError(field.state.meta.errors) ?? nameTaken;
            return (
              <FormField id={id} label="Nama buku kas" required error={error}>
                <input
                  id={id}
                  className={fieldControlClassName}
                  placeholder="Contoh: Kas Zakat"
                  autoComplete="off"
                  maxLength={60}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    setNameTaken(undefined);
                    field.handleChange(event.target.value);
                  }}
                  {...invalidProps(id, error)}
                />
              </FormField>
            );
          }}
        </form.Field>
        <form.Field name="note">
          {(field) => {
            const id = `${formId}-note`;
            const error = firstError(field.state.meta.errors);
            return (
              <FormField id={id} label="Keterangan" error={error}>
                <input
                  id={id}
                  className={fieldControlClassName}
                  placeholder="Kegunaan buku kas ini (opsional)"
                  autoComplete="off"
                  maxLength={200}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  {...invalidProps(id, error)}
                />
              </FormField>
            );
          }}
        </form.Field>

        {!ledger && restricted.length > 0 ? (
          <fieldset className="flex min-w-0 flex-col">
            <legend className="mb-[9px] text-xs font-semibold text-ink">
              Beri akses ke bendahara
            </legend>
            <ul className="flex max-h-48 flex-col divide-y divide-line overflow-y-auto rounded-lg border border-field">
              {restricted.map((treasurer) => (
                <li key={treasurer.id}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3.5 py-2.5 text-[13px] text-ink hover:bg-muted-surface">
                    <input
                      type="checkbox"
                      checked={assigned.includes(treasurer.id)}
                      onChange={(event) =>
                        setAssigned((previous) =>
                          event.target.checked
                            ? [...previous, treasurer.id]
                            : previous.filter((id) => id !== treasurer.id),
                        )
                      }
                      className="size-[17px] shrink-0 cursor-pointer rounded-[3px] accent-primary-action"
                    />
                    <span className="min-w-0 break-words">{treasurer.name}</span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-[9px] text-[11px] leading-[19px] text-ink-muted">
              Bendahara dengan akses semua buku kas langsung dapat membukanya.
            </p>
          </fieldset>
        ) : null}

        {formError ? (
          <p
            role="alert"
            className="rounded-lg bg-expense-surface px-3.5 py-3 text-xs leading-5 text-expense"
          >
            {formError}
          </p>
        ) : null}
      </form>
    </AppDialog>
  );
}
