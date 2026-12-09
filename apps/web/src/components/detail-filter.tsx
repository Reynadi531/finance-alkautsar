import { Popover, PopoverContent, PopoverTrigger } from "@keuangan-alkautsar/ui/components/popover";
import { cn } from "@keuangan-alkautsar/ui/lib/utils";
import { Check, SlidersHorizontal, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { ActionButton } from "@/components/action-button";
import { fieldControlClassName } from "@/components/form-field";
import { SearchInput } from "@/components/search-input";
import { formatAmountInput, parseAmount } from "@/components/transactions/model";
import {
  countDetailFilters,
  describeDetailFilters,
  emptyDetailFilters,
  methodFilterLabels,
  methodFilters,
  proofFilterLabels,
  proofFilters,
  scaleFilterLabels,
  scaleFilters,
  type DetailFilters,
  type MethodFilter,
  type ProofFilter,
  type ScaleFilter,
} from "@/lib/ledger-filters";

export type FilterCategory = {
  id: string;
  name: string;
  code: string;
  kind: "income" | "expense";
  archived: boolean;
};

const kindHeadings = { income: "Pemasukan", expense: "Pengeluaran" } as const;

const chipClassName =
  "flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-action/30";
const chipOn = "border-primary-action bg-action font-semibold text-ink-strong";
const chipOff = "border-field bg-white text-ink-body hover:bg-muted-surface";

const inputClassName = cn(fieldControlClassName, "h-10 px-3 text-[13px]");

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[10px] font-bold tracking-[0.08em] text-ink-label uppercase">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

type Draft = {
  categories: string[];
  methods: MethodFilter[];
  min: string;
  max: string;
  scale: ScaleFilter | undefined;
  proof: ProofFilter | undefined;
  from: string;
  to: string;
};

function toDraft(filters: DetailFilters): Draft {
  const amount = (value: number | undefined) =>
    value === undefined ? "" : formatAmountInput(String(value));
  return {
    categories: filters.categories,
    methods: filters.methods,
    min: amount(filters.min),
    max: amount(filters.max),
    scale: filters.scale,
    proof: filters.proof,
    from: filters.from ?? "",
    to: filters.to ?? "",
  };
}

function toggle<T>(list: readonly T[], item: T) {
  return list.includes(item) ? list.filter((value) => value !== item) : [...list, item];
}

/**
 * "Filter" button with a popover for the detailed filter: transaction type, payment method,
 * scale, amount range, proof attachment and (optionally) a date range. Changes apply on "Terapkan".
 */
export function DetailFilterButton({
  value,
  categories,
  showDateRange = false,
  onApply,
  className,
}: {
  value: DetailFilters;
  categories: readonly FilterCategory[];
  showDateRange?: boolean;
  onApply: (filters: DetailFilters) => void;
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => toDraft(value));
  const [categoryQuery, setCategoryQuery] = useState("");
  const [error, setError] = useState<{ field: "amount" | "dates"; message: string } | null>(null);
  const count = countDetailFilters(value);

  const kinds = [...new Set(categories.map((item) => item.kind))];
  const term = categoryQuery.trim().toLowerCase();
  const visibleCategories = term
    ? categories.filter(
        (item) => item.name.toLowerCase().includes(term) || item.code.toLowerCase().includes(term),
      )
    : categories;

  function apply() {
    const min = draft.min ? parseAmount(draft.min) : undefined;
    const max = draft.max ? parseAmount(draft.max) : undefined;
    if (min === null || max === null) {
      setError({ field: "amount", message: "Jumlah harus berupa angka rupiah, mis. 500.000." });
      return;
    }
    if (min !== undefined && max !== undefined && min > max) {
      setError({ field: "amount", message: "Jumlah minimum tidak boleh melebihi maksimum." });
      return;
    }
    if (draft.from && draft.to && draft.to < draft.from) {
      setError({ field: "dates", message: "Tanggal akhir tidak boleh sebelum tanggal mulai." });
      return;
    }
    setError(null);
    setOpen(false);
    onApply({
      categories: draft.categories,
      methods: draft.methods,
      min: min || undefined,
      max,
      scale: draft.scale,
      proof: draft.proof,
      from: showDateRange ? draft.from || undefined : undefined,
      to: showDateRange ? draft.to || undefined : undefined,
    });
  }

  function reset() {
    setError(null);
    setOpen(false);
    onApply(emptyDetailFilters);
  }

  function categoryCheckbox(item: FilterCategory) {
    const checked = draft.categories.includes(item.id);
    return (
      <label
        key={item.id}
        className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] text-ink hover:bg-muted-surface has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-action/30"
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => setDraft({ ...draft, categories: toggle(draft.categories, item.id) })}
          className="size-4 shrink-0 cursor-pointer rounded-[3px] accent-primary-action"
        />
        <span className="min-w-0 flex-1 truncate">{item.name}</span>
        <span className="shrink-0 text-[11px] text-ink-muted">
          {item.archived ? "Diarsipkan · " : ""}
          {item.code}
        </span>
      </label>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDraft(toDraft(value));
          setCategoryQuery("");
          setError(null);
        }
      }}
    >
      <PopoverTrigger
        className={cn(
          "flex h-12 w-full items-center justify-center gap-2.5 rounded-lg border border-control bg-white px-4 text-[13px] font-semibold text-ink outline-none hover:bg-muted-surface focus-visible:ring-2 focus-visible:ring-primary-action/30 sm:w-auto",
          count > 0 && "border-primary-action/40 bg-action text-action-foreground",
          className,
        )}
        aria-label={count > 0 ? `Filter detail, ${count} aktif` : "Filter detail"}
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        Filter
        {count > 0 ? (
          <span
            aria-hidden
            className="flex size-5 items-center justify-center rounded-full bg-primary-action text-[11px] text-white tabular-nums"
          >
            {count}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-[min(40rem,var(--available-height))] w-[min(26rem,calc(100vw-2rem))] gap-0 overflow-y-auto rounded-[10px] bg-white p-0 text-ink"
      >
        <form
          noValidate
          className="flex flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            apply();
          }}
        >
          <div className="flex flex-col gap-5 p-5">
            <p className="text-[13px] font-semibold">Filter detail</p>

            {showDateRange ? (
              <Section title="Rentang tanggal">
                <div className="grid grid-cols-2 gap-3">
                  {(["from", "to"] as const).map((key) => (
                    <label key={key} className="flex flex-col gap-1.5 text-xs font-semibold">
                      {key === "from" ? "Dari tanggal" : "Sampai tanggal"}
                      <input
                        type="date"
                        value={draft[key]}
                        min={key === "to" ? draft.from || undefined : undefined}
                        max={key === "from" ? draft.to || undefined : undefined}
                        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                        aria-invalid={error?.field === "dates" ? true : undefined}
                        aria-describedby={error?.field === "dates" ? `${id}-error` : undefined}
                        className={cn(inputClassName, "font-normal")}
                      />
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-ink-muted">
                  Kosongkan salah satu untuk rentang terbuka. Mengatur rentang akan menampilkan
                  semua bulan.
                </p>
              </Section>
            ) : null}

            <Section title="Tipe transaksi">
              {categories.length > 6 ? (
                <SearchInput
                  value={categoryQuery}
                  onSearch={setCategoryQuery}
                  delay={0}
                  placeholder="Cari tipe…"
                  aria-label="Cari tipe transaksi"
                  className="[&_input]:h-10"
                />
              ) : null}
              <div className="flex max-h-48 flex-col overflow-y-auto rounded-lg border border-line p-1">
                {visibleCategories.length === 0 ? (
                  <p className="px-2 py-3 text-center text-xs text-ink-muted">
                    {categories.length === 0
                      ? "Belum ada tipe transaksi."
                      : "Tipe tidak ditemukan."}
                  </p>
                ) : kinds.length > 1 ? (
                  kinds.map((kind) => {
                    const items = visibleCategories.filter((item) => item.kind === kind);
                    if (items.length === 0) return null;
                    return (
                      <div key={kind} role="group" aria-label={kindHeadings[kind]}>
                        <p className="px-2 pt-2 pb-1 text-[11px] font-semibold text-ink-muted">
                          {kindHeadings[kind]}
                        </p>
                        {items.map(categoryCheckbox)}
                      </div>
                    );
                  })
                ) : (
                  visibleCategories.map(categoryCheckbox)
                )}
              </div>
              {draft.categories.length > 0 ? (
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span>{draft.categories.length} tipe dipilih</span>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, categories: [] })}
                    className="rounded font-semibold text-link outline-none hover:underline focus-visible:ring-2 focus-visible:ring-primary-action/30"
                  >
                    Kosongkan
                  </button>
                </div>
              ) : null}
            </Section>

            <Section title="Metode pembayaran">
              <div className="flex flex-wrap gap-2">
                {methodFilters.map((method) => {
                  const checked = draft.methods.includes(method);
                  return (
                    <label key={method} className={cn(chipClassName, checked ? chipOn : chipOff)}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setDraft({ ...draft, methods: toggle(draft.methods, method) })
                        }
                        className="sr-only"
                      />
                      {checked ? <Check className="size-3.5" aria-hidden /> : null}
                      {methodFilterLabels[method]}
                    </label>
                  );
                })}
              </div>
            </Section>

            <Section title="Skala transaksi">
              <div className="flex flex-wrap gap-2">
                {([undefined, ...scaleFilters] as const).map((scale) => {
                  const checked = draft.scale === scale;
                  return (
                    <label
                      key={scale ?? "all"}
                      className={cn(chipClassName, checked ? chipOn : chipOff)}
                    >
                      <input
                        type="radio"
                        name={`${id}-scale`}
                        checked={checked}
                        onChange={() => setDraft({ ...draft, scale })}
                        className="sr-only"
                      />
                      {checked ? <Check className="size-3.5" aria-hidden /> : null}
                      {scale ? scaleFilterLabels[scale] : "Semua"}
                    </label>
                  );
                })}
              </div>
            </Section>

            <Section title="Jumlah (Rp)">
              <div className="grid grid-cols-2 gap-3">
                {(["min", "max"] as const).map((key) => (
                  <label key={key} className="flex flex-col gap-1.5 text-xs font-semibold">
                    {key === "min" ? "Minimum" : "Maksimum"}
                    <input
                      inputMode="numeric"
                      placeholder={key === "min" ? "0" : "Tanpa batas"}
                      value={draft[key]}
                      onChange={(event) =>
                        setDraft({ ...draft, [key]: formatAmountInput(event.target.value) })
                      }
                      aria-invalid={error?.field === "amount" ? true : undefined}
                      aria-describedby={error?.field === "amount" ? `${id}-error` : undefined}
                      className={cn(inputClassName, "font-normal tabular-nums")}
                    />
                  </label>
                ))}
              </div>
            </Section>

            <Section title="Bukti transaksi">
              <div className="flex flex-wrap gap-2">
                {([undefined, ...proofFilters] as const).map((proof) => {
                  const checked = draft.proof === proof;
                  return (
                    <label
                      key={proof ?? "all"}
                      className={cn(chipClassName, checked ? chipOn : chipOff)}
                    >
                      <input
                        type="radio"
                        name={`${id}-proof`}
                        checked={checked}
                        onChange={() => setDraft({ ...draft, proof })}
                        className="sr-only"
                      />
                      {checked ? <Check className="size-3.5" aria-hidden /> : null}
                      {proof ? proofFilterLabels[proof] : "Semua"}
                    </label>
                  );
                })}
              </div>
            </Section>

            {error ? (
              <p id={`${id}-error`} role="alert" className="text-xs text-expense">
                {error.message}
              </p>
            ) : null}
          </div>

          <div className="sticky bottom-0 flex justify-between gap-2 border-t border-line bg-white px-5 py-3">
            <ActionButton tone="ghost" size="sm" onClick={reset}>
              Atur ulang
            </ActionButton>
            <ActionButton type="submit" size="sm">
              Terapkan
            </ActionButton>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Removable chips for each active filter piece, plus "Hapus semua". Renders nothing when no
 * filter is active.
 */
export function ActiveFilterChips({
  value,
  categories,
  total,
  summary,
  onChange,
}: {
  value: DetailFilters;
  categories: readonly FilterCategory[];
  /** Matching row count, announced alongside the chips. */
  total: number;
  /** Extra text after the count, e.g. the matching amount. */
  summary?: ReactNode;
  onChange: (filters: DetailFilters) => void;
}) {
  const names = new Map(categories.map((item) => [item.id, item.name]));
  const chips = describeDetailFilters(value, (id) => names.get(id) ?? "Tipe tidak dikenal");
  if (chips.length === 0) return null;

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-line bg-info-surface px-4 py-3 text-action-foreground">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs font-semibold" aria-live="polite">
          Filter aktif · {new Intl.NumberFormat("id-ID").format(total)} transaksi cocok
          {summary ? <> · {summary}</> : null}
        </p>
        <button
          type="button"
          onClick={() => onChange(emptyDetailFilters)}
          className="flex shrink-0 items-center gap-1.5 self-start rounded text-[11px] font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-primary-action/30 sm:self-auto"
        >
          Hapus semua filter
          <X className="size-3" aria-hidden />
        </button>
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-label="Filter aktif">
        {chips.map((chip) => (
          <li key={chip.key}>
            <button
              type="button"
              onClick={() => onChange(chip.without)}
              aria-label={`Hapus filter ${chip.group.toLowerCase()} ${chip.label}`}
              className="flex items-center gap-1.5 rounded-full border border-primary-action/30 bg-white px-2.5 py-1 text-[11px] text-ink outline-none hover:bg-muted-surface focus-visible:ring-2 focus-visible:ring-primary-action/30"
            >
              <span className="text-ink-muted">{chip.group}:</span>
              <span className="font-semibold">{chip.label}</span>
              <X className="size-3 text-ink-muted" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
