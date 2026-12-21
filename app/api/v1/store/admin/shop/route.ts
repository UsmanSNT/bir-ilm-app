/** Do'kon egasi/menejeri: do'kon ma'lumotini tahrirlash (`?shop=<id>`): nomi, shiori, tavsifi, rangi. */
import { defineRoute } from "@/server/http/handler";
import { updateShop } from "@/server/services/shops";
import { shopFrom } from "@/server/services/store-staff";
import { shopPatchSchema, type ShopDetail, type ShopPatchInput } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<ShopPatchInput, ShopDetail>({
  schema: shopPatchSchema,
  source: "body",
  handler: async ({ request, db, identity, input }) => updateShop(db, shopFrom(request), identity.userId, input),
});

export const OPTIONS = PATCH;
