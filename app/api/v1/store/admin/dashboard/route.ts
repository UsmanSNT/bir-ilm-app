/** Do'kon paneli: davr bo'yicha buyurtmalar, tushum, kutilayotgan ishlar va ko'p sotilganlar. */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { storeDashboard } from "@/server/services/store-dashboard";
import { requireStore } from "@/server/services/store-staff";
import { DASHBOARD_PERIODS, type StoreDashboard } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({ period: z.enum(DASHBOARD_PERIODS).default("today") });
type Query = z.infer<typeof querySchema>;

export const GET = defineRoute<Query, StoreDashboard>({
  schema: querySchema,
  source: "query",
  handler: async ({ db, identity, input }) => {
    await requireStore(db, identity.userId, "orders");
    return storeDashboard(db, input.period);
  },
});

export const OPTIONS = GET;
