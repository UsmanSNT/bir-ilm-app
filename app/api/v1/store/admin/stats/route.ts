/** Do'kon statistikasi (`?shop=<id>`): kitoblar bo'yicha sotilgan, qolgan, so'ralgan — do'kon xodimlariga. */
import { defineRoute } from "@/server/http/handler";
import { shopStats } from "@/server/services/store-stats";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { statsQuerySchema, type ShopStats, type StatsQuery } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<StatsQuery, ShopStats>({
  schema: statsQuerySchema,
  source: "query",
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "orders");
    return shopStats(db, shopId, input.period);
  },
});

export const OPTIONS = GET;
