/** Do'kon bannerlari (`?shop=<id>`): ro'yxat va qo'shish — egasi yoki menejeri. */
import { defineRoute } from "@/server/http/handler";
import { createBanner, listShopBanners } from "@/server/services/shop-banners";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { bannerSchema, type BannerInput, type ShopBanner } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: ShopBanner[] }>({
  handler: async ({ request, db, identity }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "settings");
    return { items: await listShopBanners(db, shopId) };
  },
});

export const POST = defineRoute<BannerInput, { id: number; items: ShopBanner[] }>({
  schema: bannerSchema,
  source: "body",
  status: 201,
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "settings");
    return createBanner(db, shopId, input);
  },
});

export const OPTIONS = GET;
