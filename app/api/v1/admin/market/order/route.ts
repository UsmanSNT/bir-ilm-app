/** Market admini: karuseldagi slaydlar tartibi (kalitlarning to'liq ro'yxati). */
import { defineRoute } from "@/server/http/handler";
import { listAdminSlides, orderSlides } from "@/server/services/market-slides";
import { requireRole } from "@/server/services/roles";
import { marketOrderSchema, type AdminMarketSlide, type MarketOrderInput } from "@/shared/contract";

export const runtime = "edge";

export const PUT = defineRoute<MarketOrderInput, { items: AdminMarketSlide[] }>({
  schema: marketOrderSchema,
  source: "body",
  handler: async ({ db, identity, input }) => {
    await requireRole(db, identity.userId, ["admin"]);
    await orderSlides(db, input.keys);
    return { items: await listAdminSlides(db) };
  },
});

export const OPTIONS = PUT;
