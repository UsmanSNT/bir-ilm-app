/** Market admini: karuseldagi hamma slaydlar (do'konlar bannerlari ham) va yangi slayd qo'shish. */
import { defineRoute } from "@/server/http/handler";
import { createSlide, listAdminSlides } from "@/server/services/market-slides";
import { requireRole } from "@/server/services/roles";
import { marketSlideSchema, type AdminMarketSlide, type MarketSlideInput } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: AdminMarketSlide[] }>({
  handler: async ({ db, identity }) => {
    await requireRole(db, identity.userId, ["admin"]);
    return { items: await listAdminSlides(db) };
  },
});

export const POST = defineRoute<MarketSlideInput, { key: string; items: AdminMarketSlide[] }>({
  schema: marketSlideSchema,
  source: "body",
  status: 201,
  handler: async ({ db, identity, input }) => {
    await requireRole(db, identity.userId, ["admin"]);
    const key = await createSlide(db, input);
    return { key, items: await listAdminSlides(db) };
  },
});

export const OPTIONS = GET;
