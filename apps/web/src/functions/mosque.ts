import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "@/middleware/auth";
import { accessibleLedgers, hasAllLedgers } from "@/server/ledgers";
import { getMosqueName } from "@/server/mosque";

export const getAppShell = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!context.session) {
      throw new Error("Unauthorized");
    }
    const { id, name, email, role, allLedgers } = context.session.user;
    const actor = role ? { id, role, allLedgers } : null;
    const [mosqueName, ledgers] = await Promise.all([
      getMosqueName(),
      actor ? accessibleLedgers(actor) : [],
    ]);
    return {
      user: { name, email },
      mosqueName,
      role: role ?? null,
      /** Ledgers this user may open, archived ones last. */
      ledgers,
      allLedgers: actor !== null && hasAllLedgers(actor),
    };
  });
