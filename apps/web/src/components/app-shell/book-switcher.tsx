import { cn } from "@keuangan-alkautsar/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { useId } from "react";

import { bookLabels, type LedgerBook } from "@/lib/books";

const options = [
  { value: "kecil", short: "Kecil" },
  { value: "besar", short: "Besar" },
] as const satisfies readonly { value: LedgerBook; short: string }[];

/**
 * Picks the active cash book for every finance page. Switching stays on the current page but
 * drops its other search params: filters and pages refer to the previous book's data.
 */
export function BookSwitcher({ book, onNavigate }: { book: LedgerBook; onNavigate?: () => void }) {
  // The sidebar renders twice on small screens (aside + drawer), so ids must be unique.
  const labelId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <p id={labelId} className="text-[9px] font-bold tracking-[1.4px] text-brand-label uppercase">
        Pembukuan
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.07] p-1"
      >
        {options.map((option) => {
          const active = option.value === book;
          return (
            <Link
              key={option.value}
              to="."
              search={{ buku: option.value }}
              aria-label={bookLabels[option.value]}
              aria-current={active ? "true" : undefined}
              onClick={onNavigate}
              className={cn(
                "flex h-10 items-center justify-center rounded-md text-[13px] text-brand-foreground outline-none transition-colors",
                "focus-visible:ring-2 focus-visible:ring-white/70",
                active ? "bg-brand-tint font-semibold text-brand" : "hover:bg-white/[0.07]",
              )}
            >
              {option.short}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
