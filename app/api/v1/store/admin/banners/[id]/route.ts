/** Bitta banner: tahrirlash va o'chirish (egasi/menejeri). */
import { defineRoute } from "@/server/http/handler";
import { badRequest } from "@/server/http/errors";
import { deleteBanner, updateBanner } from "@/server/services/shop-banners";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { bannerSchema, type BannerInput, type ShopBanner } from "@/shared/contract";

export const runtime = "edge";

const idOf = (raw: string | undefined) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("Banner ko‘rsatilmagan.");
  return id;
};

export const PUT = defineRoute<BannerInput, { items: ShopBanner[] }>({
  schema: bannerSchema,
  source: "body",
  handler: async ({ request, db, identity, input, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "settings");
    return { items: await updateBanner(db, shopId, idOf(params.id), input) };
  },
});

export const DELETE = defineRoute<undefined, { items: ShopBanner[] }>({
  handler: async ({ request, db, identity, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "settings");
    return { items: await deleteBanner(db, shopId, idOf(params.id)) };
  },
});

export const OPTIONS = PUT;
