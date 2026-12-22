import { Link } from "@tanstack/react-router";
import { NotebookText } from "lucide-react";

import { actionButtonVariants } from "@/components/action-button";
import { PageContainer } from "@/components/page-layout";

/** Replaces the finance pages while the user has no ledger to work in. */
export function NoLedgerPanel({ canManage }: { canManage: boolean }) {
  return (
    <PageContainer>
      <div className="flex flex-col items-start gap-3 rounded-[10px] border border-line bg-white p-6 shadow-card">
        <span className="flex size-10 items-center justify-center rounded-full bg-info-surface text-brand">
          <NotebookText className="size-5" aria-hidden />
        </span>
        <h1 className="font-display text-xl font-semibold text-ink">Belum ada buku kas</h1>
        <p className="text-sm text-ink-muted">
          {canManage
            ? "Tambahkan buku kas pertama di Pengaturan Masjid untuk mulai mencatat transaksi."
            : "Belum ada buku kas yang dapat Anda akses. Minta administrator mengatur akses buku kas Anda."}
        </p>
        {canManage ? (
          <Link
            to="/dashboard/pengaturan"
            hash="buku-kas"
            className={actionButtonVariants({ tone: "brand" })}
          >
            Buka pengaturan buku kas
          </Link>
        ) : null}
      </div>
    </PageContainer>
  );
}
