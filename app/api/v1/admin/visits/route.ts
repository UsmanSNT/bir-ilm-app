/** Admin: tashriflar statistikasi (bugun, 7, 30 yoki 90 kun). */
import { defineRoute } from "@/server/http/handler";
import { requireRole } from "@/server/services/roles";
import { visitStats } from "@/server/services/visits";
import { visitStatsQuerySchema, type VisitStats, type VisitStatsQuery } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<VisitStatsQuery, VisitStats>({
  schema: visitStatsQuerySchema,
  source: "query",
  handler: async ({ db, identity, input }) => {
    await requireRole(db, identity.userId, ["admin"]);
    return visitStats(db, input.period);
  },
});

export const OPTIONS = GET;
