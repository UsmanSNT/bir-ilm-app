/** Kitob bozori: faol do'konlar ro'yxati (GET) va do'kon ochish arizasi (POST — ochgan kishi egasi bo'ladi). */
import { defineRoute } from "@/server/http/handler";
import { createShop, listShops } from "@/server/services/shops";
import { shopCreateSchema, type MyShop, type ShopCreateInput, type ShopSummary } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: ShopSummary[] }>({
  handler: async ({ db }) => ({ items: await listShops(db) }),
});

export const POST = defineRoute<ShopCreateInput, MyShop>({
  schema: shopCreateSchema,
  source: "body",
  status: 201,
  handler: async ({ db, identity, input }) => createShop(db, identity.userId, input),
});

export const OPTIONS = GET;
