/** Do'kon sahifasi: ma'lumoti va yetkazish shartlari (kitoblari — `/store/books?shop=<id>`). */
import { defineRoute } from "@/server/http/handler";
import { getShop } from "@/server/services/shops";
import type { ShopDetail } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, ShopDetail>({
  handler: async ({ db, identity, params }) => getShop(db, params.slug, identity.userId),
});

export const OPTIONS = GET;
