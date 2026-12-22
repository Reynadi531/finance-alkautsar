import { LinkTabs } from "@/components/link-tabs";

/** The two views of Laporan Kas; the chosen period carries over between them. */
export function ReportTabs({ from, to }: { from?: string; to?: string }) {
  return (
    <LinkTabs
      label="Jenis laporan kas"
      items={[
        { label: "Arus kas", to: "/dashboard/laporan", search: { from, to } },
        {
          label: "Konsolidasi",
          to: "/dashboard/laporan/konsolidasi",
          // Consolidation covers every ledger, so it leaves the one picked in the sidebar.
          search: { from, to, buku: undefined },
          matchChildren: true,
        },
      ]}
    />
  );
}
