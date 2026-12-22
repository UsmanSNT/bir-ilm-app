/** Banner fon rasmi: xom tana, Content-Type = image/jpeg|png|webp (egasi/menejeri). */
import { defineRoute } from "@/server/http/handler";
import { badRequest } from "@/server/http/errors";
import { setBannerImage } from "@/server/services/shop-banners";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import type { ShopBanner } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<undefined, { items: ShopBanner[] }>({
  status: 201,
  handler: async ({ request, db, identity, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "settings");
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest("Banner ko‘rsatilmagan.");
    const mime = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    return { items: await setBannerImage(db, shopId, id, mime, new Uint8Array(await request.arrayBuffer())) };
  },
});

export const OPTIONS = POST;
