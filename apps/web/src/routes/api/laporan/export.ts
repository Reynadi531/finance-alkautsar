import { createFileRoute } from "@tanstack/react-router";
import z from "zod";

import {
  allLedgersFileName,
  reportFileName,
  reportFormats,
  reportKindLabels,
  reportQuerySchema,
  reportTypeLabels,
  reportTypes,
  type ReportFormat,
} from "@/components/report/report-query";
import { formatRange } from "@/lib/date-range";
import { combinedLedgersLabel } from "@/lib/ledgers";
import { detailFiltersFromParams } from "@/lib/ledger-filters";
import { recordAudit } from "@/server/audit";
import { financeStaff } from "@/server/authz";
import { renderConsolidatedReport } from "@/server/consolidated-export";
import { buildConsolidatedReport } from "@/server/consolidated-report";
import { accessibleLedgers, hasAllLedgers, resolveLedgerScope } from "@/server/ledgers";
import { renderMonthlyReport } from "@/server/monthly-export";
import { buildCashReport, filterCategories } from "@/server/report";
import { renderCashReport, reportMimeTypes } from "@/server/report-export";
import { auth, db } from "@/services";

const exportSchema = reportQuerySchema.and(
  z.object({
    type: z.enum(reportTypes, { error: "Jenis laporan tidak valid." }).default("detail"),
    format: z.enum(reportFormats, { error: "Format berkas harus xlsx atau pdf." }),
    running: z.enum(["1", "0"], { error: "Opsi saldo berjalan tidak valid." }).default("1"),
  }),
);

function textResponse(message: string, status: number) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function fileResponse(
  file: Uint8Array<ArrayBuffer>,
  { fileName, format, rows }: { fileName: string; format: ReportFormat; rows: number },
) {
  return new Response(file, {
    headers: {
      "Content-Type": reportMimeTypes[format],
      "Content-Length": String(file.byteLength),
      "Content-Disposition": `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "X-Report-Rows": String(rows),
      "Cache-Control": "no-store",
    },
  });
}

/**
 * GET /api/laporan/export?[ledger=<id>&]format=xlsx|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD&kind=all|income|expense&running=1|0
 *   [&q=…&cat=id1,id2&method=Tunai,none&min=…&max=…&proof=with|without]
 * Builds the S06 cash report file from the same ledger computation as the screen and records
 * an audit entry. Admin and treasurer only.
 *
 * With `type=consolidated` it builds the consolidated statement instead: a summary of
 * every ledger and their total, then the transactions of each ledger. `type=monthly` prints
 * the same report on the DKM's monthly form. Both take only the period and format, and need
 * access to all ledgers.
 */
export const Route = createFileRoute("/api/laporan/export")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) {
          return textResponse("Sesi berakhir. Silakan masuk kembali.", 401);
        }
        const role = session.user.role;
        if (!role || !(financeStaff as readonly string[]).includes(role)) {
          return textResponse("Anda tidak memiliki akses untuk mengekspor laporan kas.", 403);
        }

        const searchParams = new URL(request.url).searchParams;
        const params = Object.fromEntries(searchParams);
        const parsed = exportSchema.safeParse(params);
        if (!parsed.success) {
          const message = parsed.error.issues[0]?.message ?? "Parameter ekspor tidak valid.";
          return textResponse(message, 400);
        }
        const { type, format, running, ...base } = parsed.data;
        // `from`/`to` in the URL are the report period, never part of the detailed filter.
        const { from: _from, to: _to, ...filters } = detailFiltersFromParams(searchParams);
        const query = { ...base, filters };

        const actor = { ...session.user, role };

        if (type !== "detail") {
          if (!hasAllLedgers(actor)) {
            return textResponse(
              `${reportTypeLabels[type]} hanya untuk pengguna dengan akses ke semua buku kas.`,
              403,
            );
          }
          const range = { from: base.from, to: base.to };
          const report = await buildConsolidatedReport(range, await accessibleLedgers(actor));
          const stamp = { exportedBy: session.user.name, exportedAt: new Date() };
          const file =
            type === "monthly"
              ? await renderMonthlyReport(report, await filterCategories(), format, stamp)
              : await renderConsolidatedReport(report, format, stamp);
          const rows = report.incomeCount + report.expenseCount;
          const fileName = allLedgersFileName(type, report.mosqueName, range, format);
          await recordAudit(db, {
            actorId: session.user.id,
            action: "create",
            entity: "report",
            entityId: crypto.randomUUID(),
            entityLabel: `${reportTypeLabels[type]} · ${formatRange(range)}`,
            summary: `Mengekspor ${reportTypeLabels[type].toLowerCase()}`,
            after: {
              ledgerName: combinedLedgersLabel(true),
              format,
              ...range,
              scope: type === "monthly" ? "Bulanan" : "Konsolidasi",
            },
            note: `${fileName} · ${report.ledgers.length} buku kas · ${rows} transaksi`,
          });
          return fileResponse(file, { fileName, format, rows });
        }

        if (query.ledger && !(await accessibleLedgers(actor)).some((l) => l.id === query.ledger)) {
          return textResponse("Buku kas tidak ditemukan atau tidak dapat Anda akses.", 403);
        }
        const report = await buildCashReport(query, await resolveLedgerScope(actor, query.ledger));
        const file = await renderCashReport(report, format, {
          running: running === "1",
          exportedBy: session.user.name,
          exportedAt: new Date(),
        });
        const fileName = reportFileName(report.mosqueName, report.ledgerName, query, format);

        await recordAudit(db, {
          actorId: session.user.id,
          action: "create",
          entity: "report",
          entityId: crypto.randomUUID(),
          entityLabel: `Laporan kas · ${formatRange(query)}`,
          summary: "Mengekspor laporan kas",
          after: {
            ledgerName: report.ledgerLabel,
            format,
            from: query.from,
            to: query.to,
            scope: reportKindLabels[query.kind],
            ...(report.filterSummary ? { filter: report.filterSummary } : {}),
          },
          note: `${fileName} · ${report.rows.length} transaksi${running === "1" ? "" : " · tanpa saldo berjalan"}`,
        });

        return fileResponse(file, { fileName, format, rows: report.rows.length });
      },
    },
  },
});
