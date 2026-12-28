/** Bir Ilm admini: istalgan do'konning statistikasi (nazorat uchun, faqat ko'rish). */
import { defineRoute } from "@/server/http/handler";
import { requireRole } from "@/server/services/roles";
import { assertShopExists } from "@/server/services/shops";
import { shopStats } from "@/server/services/store-stats";
import { statsQuerySchema, type ShopStats, type StatsQuery } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<StatsQuery, ShopStats>({
  schema: statsQuerySchema,
  source: "query",
  handler: async ({ db, identity, input, params }) => {
    await requireRole(db, identity.userId, ["admin"]);
    await assertShopExists(db, params.id);
    return shopStats(db, params.id, input.period);
  },
});

export const OPTIONS = GET;
