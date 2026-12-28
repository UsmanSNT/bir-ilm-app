/** Market admini: bitta slaydni tahrirlash, ko'rsatish yoki yashirish, o'chirish. */
import { defineRoute } from "@/server/http/handler";
import { deleteSlide, listAdminSlides, setSlideVisible, updateSlide } from "@/server/services/market-slides";
import { requireRole } from "@/server/services/roles";
import { marketSlideSchema, marketVisibilitySchema, type AdminMarketSlide, type MarketSlideInput, type MarketVisibilityInput } from "@/shared/contract";

export const runtime = "edge";

type Items = { items: AdminMarketSlide[] };

export const PUT = defineRoute<MarketSlideInput, Items>({
  schema: marketSlideSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => {
    await requireRole(db, identity.userId, ["admin"]);
    await updateSlide(db, params.key, input);
    return { items: await listAdminSlides(db) };
  },
});

export const PATCH = defineRoute<MarketVisibilityInput, Items>({
  schema: marketVisibilitySchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => {
    await requireRole(db, identity.userId, ["admin"]);
    await setSlideVisible(db, params.key, input.visible);
    return { items: await listAdminSlides(db) };
  },
});

export const DELETE = defineRoute<undefined, Items>({
  handler: async ({ db, identity, params }) => {
    await requireRole(db, identity.userId, ["admin"]);
    await deleteSlide(db, params.key);
    return { items: await listAdminSlides(db) };
  },
});

export const OPTIONS = PUT;
