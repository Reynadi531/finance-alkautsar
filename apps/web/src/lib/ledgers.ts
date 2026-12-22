import z from "zod";

/** Client-safe pieces of multiple ledgers ("buku kas"); the queries live in `server/ledgers.ts`. */

export type LedgerRef = {
  id: string;
  name: string;
  /** Archived ledgers stay readable and counted, but accept no changes. */
  archived: boolean;
};

export const ledgerIdSchema = z.string().min(1).max(64);

/**
 * `?buku=<ledger id>` on every dashboard route picks the active ledger; without it, pages
 * combine every ledger the user may open.
 */
export const ledgerSearchShape = {
  buku: ledgerIdSchema.optional().catch(undefined),
};

/** Name of the combined view. A restricted treasurer's "all" is only their own ledgers. */
export function combinedLedgersLabel(allLedgers: boolean) {
  return allLedgers ? "Semua buku kas" : "Semua buku saya";
}

export const ledgerFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama buku kas wajib diisi.")
    .max(60, "Nama buku kas maksimal 60 karakter."),
  note: z.string().trim().max(200, "Keterangan maksimal 200 karakter."),
});

/** What a treasurer may open: everything, or the listed ledgers. */
export const ledgerAccessSchema = z
  .object({
    all: z.boolean(),
    ledgerIds: z.array(ledgerIdSchema).max(500),
  })
  .refine((access) => access.all || access.ledgerIds.length > 0, {
    message: "Pilih minimal satu buku kas.",
  });
export type LedgerAccess = z.infer<typeof ledgerAccessSchema>;

export const fullLedgerAccess: LedgerAccess = { all: true, ledgerIds: [] };
