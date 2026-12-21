/** Bir Ilm admini: barcha do'konlar, arizalar bilan birga. */
import { defineRoute } from "@/server/http/handler";
import { requireRole } from "@/server/services/roles";
import { listShops } from "@/server/services/shops";
import type { ShopSummary } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: ShopSummary[] }>({
  handler: async ({ db, identity }) => {
    await requireRole(db, identity.userId, ["admin"], "Do‘konlar ro‘yxati faqat Bir Ilm admini uchun.");
    return { items: await listShops(db, true) };
  },
});

export const OPTIONS = GET;
