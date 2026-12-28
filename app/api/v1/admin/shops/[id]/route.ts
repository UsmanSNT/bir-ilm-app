/** Bir Ilm admini: do'kon holati — tasdiqlash (active), bloklash (suspended), o'chirish (deleted). */
import { defineRoute } from "@/server/http/handler";
import { setShopStatus } from "@/server/services/shops";
import { shopStatusSchema, type ShopStatusInput, type AdminShop } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<ShopStatusInput, { items: AdminShop[] }>({
  schema: shopStatusSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => ({ items: await setShopStatus(db, identity.userId, params.id, input.status) }),
});

export const OPTIONS = PATCH;
