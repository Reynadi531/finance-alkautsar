import { cn } from "@keuangan-alkautsar/ui/lib/utils";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

const toneClassName = {
  income: "text-income",
  expense: "text-expense",
  balance: "text-balance",
  neutral: "text-ink-strong",
} as const;

export type StatTone = keyof typeof toneClassName;

/** Widest digit in the display font, in em, with a little room to spare. */
const digitWidth = 0.58;

/**
 * Long amounts shrink to the card's width instead of losing digits. `nowrap` is set here because
 * the `text-balance` tone color is also Tailwind's `text-wrap: balance` utility.
 */
function fitToCard(value: ReactNode) {
  const length = typeof value === "string" ? value.length : 0;
  return {
    whiteSpace: "nowrap",
    fontSize: length
      ? `min(var(--stat-size), calc(100cqi / ${(length * digitWidth).toFixed(2)}))`
      : "var(--stat-size)",
  } as const;
}

/** Summary figure: label with optional icon, large value, one line of context. */
export function StatCard({
  label,
  value,
  caption,
  tone = "neutral",
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  tone?: StatTone;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-[10px] border border-line bg-white p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-xs font-semibold text-ink-label">{label}</p>
        {Icon ? <Icon className="size-[18px] shrink-0 text-ink-strong" aria-hidden /> : null}
      </div>
      <div className="@container flex h-[39px] items-center sm:h-[45px]">
        <p
          style={fitToCard(value)}
          className={cn(
            "truncate font-display font-semibold tracking-[-0.02em] tabular-nums [--stat-size:26px] sm:[--stat-size:30px]",
            toneClassName[tone],
          )}
        >
          {value}
        </p>
      </div>
      {caption ? <div className="text-[11px] leading-[18px] text-ink-muted">{caption}</div> : null}
    </div>
  );
}
