/** Market tepasidagi aylanuvchi bannerlar (faol do'konlarniki). */
import { defineRoute } from "@/server/http/handler";
import { listPublicBanners } from "@/server/services/shop-banners";
import type { ShopBanner } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: ShopBanner[] }>({
  handler: async ({ db }) => ({ items: await listPublicBanners(db) }),
});

export const OPTIONS = GET;
