import { user } from "@keuangan-alkautsar/db/schema/auth";
import { ledger, ledgerAccess, ledgerTransaction } from "@keuangan-alkautsar/db/schema/finance";
import { createServerFn } from "@tanstack/react-start";
import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import z from "zod";

import { ledgerAccessSchema, ledgerFormSchema, ledgerIdSchema } from "@/lib/ledgers";
import { authMiddleware } from "@/middleware/auth";
import { recordAudit, type AuditSnapshots } from "@/server/audit";
import { adminOnly, requireRole } from "@/server/authz";
import { uniqueViolation } from "@/server/db-errors";
import { describeLedgerAccess, writeLedgerAccess, type LedgerTx } from "@/server/ledgers";
import { db } from "@/services";

type LedgerRow = typeof ledger.$inferSelect;

export type LedgerMutationResult =
  | { ok: true }
  | { ok: false; message: string; field?: "name" | "note" };

export type LedgerSettings = Awaited<ReturnType<typeof getLedgerSettings>>;
export type LedgerItem = LedgerSettings["ledgers"][number];
export type TreasurerItem = LedgerSettings["treasurers"][number];

/** Settings data: every ledger with its balance, and every treasurer with their access. */
export const getLedgerSettings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    requireRole(context.session, adminOnly);
    const [ledgers, usageRows, treasurers, accessRows] = await Promise.all([
      db
        .select()
        .from(ledger)
        .orderBy(sql`${ledger.archivedAt} is not null`, asc(ledger.createdAt), asc(ledger.name)),
      db
        .select({
          ledgerId: ledgerTransaction.ledgerId,
          // Soft-deleted rows still reference the ledger, so they block hard deletion.
          references: sql<number>`count(*)::int`,
          transactions: sql<number>`(count(*) filter (where ${ledgerTransaction.deletedAt} is null))::int`,
          balance: sql<string>`coalesce(sum(case when ${ledgerTransaction.kind} = 'income' then ${ledgerTransaction.amount} else -${ledgerTransaction.amount} end) filter (where ${ledgerTransaction.deletedAt} is null), 0)`,
        })
        .from(ledgerTransaction)
        .groupBy(ledgerTransaction.ledgerId),
      db
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          allLedgers: user.allLedgers,
          deactivatedAt: user.deactivatedAt,
        })
        .from(user)
        .where(eq(user.role, "treasurer"))
        .orderBy(sql`${user.deactivatedAt} is not null`, asc(user.name)),
      db.select().from(ledgerAccess),
    ]);

    const usage = new Map(usageRows.map((row) => [row.ledgerId, row]));
    return {
      ledgers: ledgers.map((row) => {
        const stats = usage.get(row.id);
        return {
          id: row.id,
          name: row.name,
          note: row.note,
          archived: row.archivedAt !== null,
          transactionCount: stats?.transactions ?? 0,
          balance: Number(stats?.balance ?? 0),
          deletable: (stats?.references ?? 0) === 0,
        };
      }),
      treasurers: treasurers.map(({ deactivatedAt, ...row }) => ({
        ...row,
        active: deactivatedAt === null,
        ledgerIds: accessRows
          .filter((access) => access.userId === row.id)
          .map((access) => access.ledgerId),
      })),
    };
  });

const verbs = {
  create: "Menambahkan",
  update: "Mengubah",
  archive: "Mengarsipkan",
  restore: "Memulihkan",
  delete: "Menghapus",
} as const;

function snapshot(row: LedgerRow): AuditSnapshots["ledger"] {
  return { name: row.name, note: row.note, archived: row.archivedAt !== null };
}

async function audit(
  tx: LedgerTx,
  actorId: string,
  action: keyof typeof verbs,
  before: LedgerRow | null,
  after: LedgerRow | null,
) {
  const row = (after ?? before)!;
  await recordAudit(tx, {
    actorId,
    action,
    entity: "ledger",
    entityId: row.id,
    entityLabel: row.name,
    summary: `${verbs[action]} buku kas`,
    before: before ? snapshot(before) : null,
    after: after ? snapshot(after) : null,
  });
}

const notFound = {
  ok: false,
  message: "Buku kas tidak ditemukan. Muat ulang halaman, lalu coba lagi.",
} as const;

async function findLedger(tx: LedgerTx, id: string) {
  const [row] = await tx.select().from(ledger).where(eq(ledger.id, id)).for("update");
  return row ?? null;
}

async function isLastActive(tx: LedgerTx, id: string) {
  const [{ others }] = await tx
    .select({ others: count() })
    .from(ledger)
    .where(and(isNull(ledger.archivedAt), ne(ledger.id, id)));
  return others === 0;
}

async function setAccessWithAudit(
  tx: LedgerTx,
  actorId: string,
  target: { id: string; name: string; email: string },
  access: z.infer<typeof ledgerAccessSchema>,
) {
  const before = await describeLedgerAccess(tx, target.id);
  await writeLedgerAccess(tx, target.id, access);
  const after = await describeLedgerAccess(tx, target.id);
  if (before === after) return false;
  await recordAudit(tx, {
    actorId,
    action: "update",
    entity: "user",
    entityId: target.id,
    entityLabel: `${target.name} · ${target.email}`,
    summary: "Mengubah akses buku kas bendahara",
    before: { ledgerAccess: before },
    after: { ledgerAccess: after },
  });
  return true;
}

/**
 * Creates (no `id`) or renames a ledger. `treasurerIds` is only read on create: those
 * treasurers get the new ledger on top of the ones they already have.
 */
export const saveLedger = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    ledgerFormSchema.extend({
      id: ledgerIdSchema.optional(),
      treasurerIds: z.array(z.string().min(1)).max(500).default([]),
    }),
  )
  .handler(async ({ context, data }): Promise<LedgerMutationResult> => {
    const actor = requireRole(context.session, adminOnly);
    const values = { name: data.name, note: data.note || null };
    try {
      return await db.transaction(async (tx): Promise<LedgerMutationResult> => {
        if (data.id) {
          const before = await findLedger(tx, data.id);
          if (!before) return notFound;
          if (before.name === values.name && before.note === values.note) return { ok: true };
          const [after] = await tx
            .update(ledger)
            .set(values)
            .where(eq(ledger.id, before.id))
            .returning();
          await audit(tx, actor.id, "update", before, after);
          return { ok: true };
        }

        const [created] = await tx.insert(ledger).values(values).returning();
        await audit(tx, actor.id, "create", null, created);
        if (data.treasurerIds.length > 0) {
          // Treasurers with full access already see the new ledger.
          const targets = await tx
            .select({ id: user.id, name: user.name, email: user.email })
            .from(user)
            .where(
              and(
                inArray(user.id, data.treasurerIds),
                eq(user.role, "treasurer"),
                eq(user.allLedgers, false),
              ),
            );
          for (const target of targets) {
            const current = await tx
              .select({ ledgerId: ledgerAccess.ledgerId })
              .from(ledgerAccess)
              .where(eq(ledgerAccess.userId, target.id));
            await setAccessWithAudit(tx, actor.id, target, {
              all: false,
              ledgerIds: [...current.map((row) => row.ledgerId), created.id],
            });
          }
        }
        return { ok: true };
      });
    } catch (error) {
      if (uniqueViolation(error) === "ledger_name_idx") {
        return {
          ok: false,
          field: "name",
          message: `Nama “${values.name}” sudah dipakai buku kas lain.`,
        };
      }
      throw error;
    }
  });

/** Archiving closes a ledger: it stays readable and counted, but accepts no changes. */
export const setLedgerArchived = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: ledgerIdSchema, archived: z.boolean() }))
  .handler(async ({ context, data }): Promise<LedgerMutationResult> => {
    const actor = requireRole(context.session, adminOnly);
    return db.transaction(async (tx): Promise<LedgerMutationResult> => {
      const before = await findLedger(tx, data.id);
      if (!before) return notFound;
      if ((before.archivedAt !== null) === data.archived) return { ok: true };
      if (data.archived && (await isLastActive(tx, before.id))) {
        return { ok: false, message: "Harus ada minimal satu buku kas aktif." };
      }
      const [after] = await tx
        .update(ledger)
        .set({ archivedAt: data.archived ? new Date() : null })
        .where(eq(ledger.id, before.id))
        .returning();
      await audit(tx, actor.id, data.archived ? "archive" : "restore", before, after);
      return { ok: true };
    });
  });

/** Permanently deletes a ledger that no transaction (including deleted ones) references. */
export const deleteLedger = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: ledgerIdSchema }))
  .handler(async ({ context, data }): Promise<LedgerMutationResult> => {
    const actor = requireRole(context.session, adminOnly);
    return db.transaction(async (tx): Promise<LedgerMutationResult> => {
      const before = await findLedger(tx, data.id);
      if (!before) return notFound;
      const [{ references }] = await tx
        .select({ references: count() })
        .from(ledgerTransaction)
        .where(eq(ledgerTransaction.ledgerId, before.id));
      if (references > 0) {
        return {
          ok: false,
          message:
            "Buku kas yang sudah berisi transaksi tidak bisa dihapus, tetapi dapat diarsipkan.",
        };
      }
      if (before.archivedAt === null && (await isLastActive(tx, before.id))) {
        return { ok: false, message: "Harus ada minimal satu buku kas aktif." };
      }
      await tx.delete(ledger).where(eq(ledger.id, before.id));
      await audit(tx, actor.id, "delete", before, null);
      return { ok: true };
    });
  });

/** Sets which ledgers a treasurer may open; takes effect on their next request. */
export const setLedgerAccess = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ userId: z.string().min(1), access: ledgerAccessSchema }))
  .handler(async ({ context, data }) => {
    const actor = requireRole(context.session, adminOnly);
    return db.transaction(async (tx) => {
      const [target] = await tx
        .select({ id: user.id, name: user.name, email: user.email, role: user.role })
        .from(user)
        .where(eq(user.id, data.userId));
      if (target?.role !== "treasurer") {
        throw new Error("Pengguna ini bukan bendahara. Muat ulang halaman, lalu coba lagi.");
      }
      return { changed: await setAccessWithAudit(tx, actor.id, target, data.access) };
    });
  });
