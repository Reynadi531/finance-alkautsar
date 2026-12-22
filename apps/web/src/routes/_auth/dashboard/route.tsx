import {
  Outlet,
  createFileRoute,
  redirect,
  retainSearchParams,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import z from "zod";

import { ActionButton } from "@/components/action-button";
import { AppShell } from "@/components/app-shell/app-shell";
import { NoLedgerPanel } from "@/components/ledgers/no-ledger-panel";
import { getAppShell } from "@/functions/mosque";
import { authClient } from "@/lib/auth-client";
import { ledgerSearchShape } from "@/lib/ledgers";

/** Pages that show or record transactions and so need at least one ledger. */
const ledgerPages = /^\/dashboard(\/transaksi\/.*|\/laporan(\/.*)?)?\/?$/;

export const Route = createFileRoute("/_auth/dashboard")({
  // Links keep `?buku=`, so the user stays in the chosen ledger while moving around.
  validateSearch: z.object(ledgerSearchShape),
  search: { middlewares: [retainSearchParams(["buku"])] },
  beforeLoad: async ({ search }) => {
    const shell = await getAppShell();
    // A deleted ledger, or one whose access was withdrawn: fall back to the combined view.
    if (search.buku && !shell.ledgers.some((ledger) => ledger.id === search.buku)) {
      throw redirect({
        to: ".",
        replace: true,
        search: (previous) => ({ ...previous, buku: undefined }),
      });
    }
    return { shell };
  },
  component: AppLayout,
});

function AppLayout() {
  const { shell } = Route.useRouteContext();
  const pathname = useLocation({ select: (location) => location.pathname });

  if (!shell.role) {
    return <NoAccess email={shell.user.email} mosqueName={shell.mosqueName} />;
  }

  return (
    <AppShell user={shell.user} mosqueName={shell.mosqueName} role={shell.role}>
      {shell.ledgers.length === 0 && ledgerPages.test(pathname) ? (
        <NoLedgerPanel canManage={shell.role === "admin"} />
      ) : (
        <Outlet />
      )}
    </AppShell>
  );
}

function NoAccess({ email, mosqueName }: { email: string; mosqueName: string }) {
  const navigate = useNavigate();

  return (
    <main className="flex min-h-svh items-center justify-center bg-canvas px-4">
      <div className="flex w-full max-w-md flex-col gap-5 rounded-[10px] border border-line bg-white p-8 shadow-card">
        <p className="font-display text-xl font-bold tracking-[-0.7px] text-brand">ruangmasjid</p>
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-semibold tracking-[-0.8px] text-ink">
            Belum ada akses
          </h1>
          <p className="text-sm text-ink-muted">
            Akun {email} belum memiliki peran di {mosqueName}. Minta administrator menambahkan akun
            ini sebagai pengurus.
          </p>
        </div>
        <ActionButton
          tone="outline"
          className="self-start"
          onClick={() =>
            authClient.signOut({
              fetchOptions: { onSuccess: () => navigate({ to: "/login" }) },
            })
          }
        >
          Keluar
        </ActionButton>
      </div>
    </main>
  );
}
