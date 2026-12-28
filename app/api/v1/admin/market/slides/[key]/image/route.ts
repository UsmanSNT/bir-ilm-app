/** Market admini: slayd rasmini almashtirish (xom tana, Content-Type = image/jpeg|png|webp) yoki asliga qaytarish. */
import { defineRoute } from "@/server/http/handler";
import { clearSlideImage, listAdminSlides, setSlideImage } from "@/server/services/market-slides";
import { requireRole } from "@/server/services/roles";
import type { AdminMarketSlide } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<undefined, { items: AdminMarketSlide[] }>({
  status: 201,
  handler: async ({ request, db, identity, params }) => {
    await requireRole(db, identity.userId, ["admin"]);
    const mime = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    await setSlideImage(db, params.key, mime, new Uint8Array(await request.arrayBuffer()));
    return { items: await listAdminSlides(db) };
  },
});

export const DELETE = defineRoute<undefined, { items: AdminMarketSlide[] }>({
  handler: async ({ db, identity, params }) => {
    await requireRole(db, identity.userId, ["admin"]);
    await clearSlideImage(db, params.key);
    return { items: await listAdminSlides(db) };
  },
});

export const OPTIONS = POST;
