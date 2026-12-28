/** Bir Ilm admini: barcha do'konlar, arizalar bilan birga. */
import { defineRoute } from "@/server/http/handler";
import { requireRole } from "@/server/services/roles";
import { listAdminShops } from "@/server/services/shops";
import type { AdminShop } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: AdminShop[] }>({
  handler: async ({ db, identity }) => {
    await requireRole(db, identity.userId, ["admin"], "Do‘konlar ro‘yxati faqat Bir Ilm admini uchun.");
    return { items: await listAdminShops(db) };
  },
});

export const OPTIONS = GET;
