import { user } from "@keuangan-alkautsar/db/schema/auth";
import { ledger, ledgerAccess, ledgerTransaction } from "@keuangan-alkautsar/db/schema/finance";
import { asc, eq, inArray, sql } from "drizzle-orm";

import { combinedLedgersLabel, type LedgerAccess, type LedgerRef } from "@/lib/ledgers";
import type { UserRole } from "@/server/mosque";
import { db } from "@/services";

/**
 * Who may open which ledger. Administrators and viewers see all of them; a treasurer sees all
 * or only the assigned ones. Every finance query must be limited to a `LedgerScope`.
 */

export type LedgerUser = { id: string; role: UserRole; allLedgers?: boolean | null };
export type LedgerTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function hasAllLedgers(actor: LedgerUser) {
  return actor.role !== "treasurer" || actor.allLedgers === true;
}

/** Ledgers the user may open: active first, then in the order they were added. */
export async function accessibleLedgers(actor: LedgerUser): Promise<LedgerRef[]> {
  return db
    .select({
      id: ledger.id,
      name: ledger.name,
      archived: sql<boolean>`${ledger.archivedAt} is not null`,
    })
    .from(ledger)
    .where(
      hasAllLedgers(actor)
        ? undefined
        : inArray(
            ledger.id,
            db
              .select({ id: ledgerAccess.ledgerId })
              .from(ledgerAccess)
              .where(eq(ledgerAccess.userId, actor.id)),
          ),
    )
    .orderBy(sql`${ledger.archivedAt} is not null`, asc(ledger.createdAt), asc(ledger.name));
}

export type LedgerScope = {
  /** Ledgers to read; empty when the user has none, which matches no rows. */
  ids: string[];
  /** The single ledger in scope, or null when several are combined. */
  ledger: LedgerRef | null;
  /** For report headers and the change log, e.g. "Kas Utama" or "Kas Zakat, Kas Yatim". */
  label: string;
};

/** Scope for a requested ledger, or for every accessible one. Throws without access. */
export async function resolveLedgerScope(
  actor: LedgerUser,
  ledgerId: string | undefined,
): Promise<LedgerScope> {
  const ledgers = await accessibleLedgers(actor);
  if (ledgerId) {
    const requested = ledgers.find((row) => row.id === ledgerId);
    if (!requested) throw new Error("Buku kas tidak ditemukan atau tidak dapat Anda akses.");
    return { ids: [requested.id], ledger: requested, label: requested.name };
  }
  const only = ledgers.length === 1 ? ledgers[0] : null;
  return {
    ids: ledgers.map((row) => row.id),
    ledger: only,
    label:
      only?.name ??
      (hasAllLedgers(actor)
        ? combinedLedgersLabel(true)
        : ledgers.map((row) => row.name).join(", ") || "Tanpa buku kas"),
  };
}

export function inScope(scope: LedgerScope) {
  return inArray(ledgerTransaction.ledgerId, scope.ids);
}

/** Replaces a treasurer's access. Throws when a chosen ledger no longer exists. */
export async function writeLedgerAccess(tx: LedgerTx, userId: string, access: LedgerAccess) {
  const ledgerIds = access.all ? [] : [...new Set(access.ledgerIds)];
  if (ledgerIds.length > 0) {
    const found = await tx
      .select({ id: ledger.id })
      .from(ledger)
      .where(inArray(ledger.id, ledgerIds));
    if (found.length !== ledgerIds.length) {
      throw new Error("Ada buku kas yang sudah dihapus. Muat ulang halaman, lalu coba lagi.");
    }
  }
  await tx.update(user).set({ allLedgers: access.all }).where(eq(user.id, userId));
  await tx.delete(ledgerAccess).where(eq(ledgerAccess.userId, userId));
  if (ledgerIds.length > 0) {
    await tx.insert(ledgerAccess).values(ledgerIds.map((ledgerId) => ({ userId, ledgerId })));
  }
}

/** A treasurer's stored access in words, for change-log snapshots. */
export async function describeLedgerAccess(tx: LedgerTx, userId: string) {
  const [account] = await tx
    .select({ allLedgers: user.allLedgers })
    .from(user)
    .where(eq(user.id, userId));
  if (account?.allLedgers) return combinedLedgersLabel(true);
  const rows = await tx
    .select({ name: ledger.name })
    .from(ledgerAccess)
    .innerJoin(ledger, eq(ledger.id, ledgerAccess.ledgerId))
    .where(eq(ledgerAccess.userId, userId))
    .orderBy(asc(ledger.name));
  return rows.map((row) => row.name).join(", ") || "Tanpa buku kas";
}
