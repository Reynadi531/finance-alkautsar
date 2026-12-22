import { createFileRoute } from "@tanstack/react-router";

import { toCsv } from "@/components/transactions/csv";
import { kindCopy, monthParamSchema } from "@/components/transactions/model";
import { detailFiltersFromParams } from "@/lib/ledger-filters";
import { accessibleLedgers, resolveLedgerScope } from "@/server/ledgers";
import { selectTransactions, transactionFilters, withRef } from "@/server/transactions";
import { auth } from "@/services";

/**
 * GET /api/transaksi/ekspor?[ledger=<id>&]kind=income&month=2026-10&q=infaq&cat=…&method=…&min=…&max=…&proof=…
 * &from=…&to=… — CSV of the list's current search and detailed filter.
 */
export const Route = createFileRoute("/api/transaksi/ekspor")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        const role = session?.user.role;
        if (!session || (role !== "admin" && role !== "treasurer")) {
          return new Response("Unauthorized", { status: 401 });
        }
        const params = new URL(request.url).searchParams;
        const kind = params.get("kind");
        const month = monthParamSchema.safeParse(params.get("month") ?? "all");
        if ((kind !== "income" && kind !== "expense") || !month.success) {
          return new Response("Parameter tidak valid", { status: 400 });
        }
        const actor = { ...session.user, role };
        const ledgerId = params.get("ledger") ?? undefined;
        if (ledgerId && !(await accessibleLedgers(actor)).some((row) => row.id === ledgerId)) {
          return new Response("Buku kas tidak ditemukan", { status: 403 });
        }
        const scope = await resolveLedgerScope(actor, ledgerId);
        const q = (params.get("q") ?? "").slice(0, 100);
        const filters = detailFiltersFromParams(params);

        const rows = (
          await selectTransactions(transactionFilters(scope, kind, month.data, q, filters))
        ).map(withRef);
        const isExpense = kind === "expense";
        const header = [
          "Referensi",
          "Tanggal",
          "Buku kas",
          "Kode tipe",
          "Tipe",
          "Jumlah (Rp)",
          "Metode pembayaran",
          ...(isExpense ? ["Penerima"] : []),
          "Keterangan",
          "Bukti",
        ];
        const body = rows.map((row) => [
          row.ref,
          row.effectiveDate,
          row.ledgerName,
          row.categoryCode,
          row.categoryName,
          row.amount,
          row.paymentMethod,
          ...(isExpense ? [row.recipient] : []),
          row.description,
          row.proofFileName,
        ]);
        const period =
          filters.from || filters.to
            ? `${filters.from ?? "awal"}-sd-${filters.to ?? "akhir"}`
            : month.data === "all"
              ? "semua"
              : month.data;
        const fileName = `${kindCopy[kind].noun}-${period}.csv`;
        return new Response(toCsv([header, ...body]), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${fileName}"`,
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
