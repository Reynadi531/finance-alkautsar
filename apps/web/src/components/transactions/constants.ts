/** Dependency-free transaction constants, shared by the model and `lib/ledger-filters`. */

export const MAX_AMOUNT = 999_999_999_999;

export const paymentMethods = ["Tunai", "Transfer", "QRIS"] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

export const transactionScales = ["kecil", "besar"] as const;
export type TransactionScale = (typeof transactionScales)[number];

export const transactionScaleLabels: Record<TransactionScale, string> = {
  kecil: "Transaksi kecil",
  besar: "Transaksi besar",
};
