import z from "zod";

/**
 * The mosque keeps two independent cash books. Every transaction type, transaction, balance
 * and report belongs to exactly one of them. Mirrors `ledgerBooks` in the db schema; kept
 * separate so client code never imports the schema.
 */
export const ledgerBooks = ["kecil", "besar"] as const;
export type LedgerBook = (typeof ledgerBooks)[number];

/** Rows from before the split, and a URL without `buku`, mean Pembukuan Besar. */
export const DEFAULT_BOOK: LedgerBook = "besar";

export const ledgerBookSchema = z.enum(ledgerBooks, { error: "Buku kas tidak dikenal." });

export const bookLabels = {
  kecil: "Pembukuan Kecil",
  besar: "Pembukuan Besar",
} as const satisfies Record<LedgerBook, string>;

/** `?buku=kecil|besar` on every dashboard route; retained across navigation by the layout. */
export const bookSearchShape = {
  buku: ledgerBookSchema.optional().catch(undefined),
};

export function resolveBook(search: { buku?: LedgerBook }): LedgerBook {
  return search.buku ?? DEFAULT_BOOK;
}

/** Reads `book` from API query strings; missing means the default book, unknown is invalid. */
export function bookFromParams(params: URLSearchParams) {
  return ledgerBookSchema.safeParse(params.get("book") ?? DEFAULT_BOOK);
}

/** File-name fragment, e.g. "Kas-Kecil". */
export const bookFileLabels = {
  kecil: "Kas-Kecil",
  besar: "Kas-Besar",
} as const satisfies Record<LedgerBook, string>;
