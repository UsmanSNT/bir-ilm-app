/** Admin: kelgan murojaat va shikoyatlar (`scope` — Bir Ilm sayti yoki do'konlar haqida). */
import { defineRoute } from "@/server/http/handler";
import { listAdminAppeals } from "@/server/services/appeals";
import { requireRole } from "@/server/services/roles";
import { appealsQuerySchema, type AdminAppeals, type AppealsQuery } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<AppealsQuery, AdminAppeals>({
  schema: appealsQuerySchema,
  source: "query",
  handler: async ({ db, identity, input }) => {
    await requireRole(db, identity.userId, ["admin"]);
    return listAdminAppeals(db, input.scope, input.status);
  },
});

export const OPTIONS = GET;
