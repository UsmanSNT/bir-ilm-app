/** «Admin boshqaruvi»: do'konlar kesimida savdo va bo'limlar yonidagi sonlar. */
import { defineRoute } from "@/server/http/handler";
import { requireRole } from "@/server/services/roles";
import { adminOverview } from "@/server/services/store-stats";
import { statsQuerySchema, type AdminOverview, type StatsQuery } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<StatsQuery, AdminOverview>({
  schema: statsQuerySchema,
  source: "query",
  handler: async ({ db, identity, input }) => {
    await requireRole(db, identity.userId, ["admin"]);
    return adminOverview(db, input.period);
  },
});

export const OPTIONS = GET;
