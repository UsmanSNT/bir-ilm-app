/** Do'kon xodimi (Bir Ilm rolidan mustaqil): buyurtma holatini o'zgartirish. */
import { defineRoute } from "@/server/http/handler";
import { badRequest } from "@/server/http/errors";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { setOrderStatus } from "@/server/services/store";
import { orderStatusSchema, type OrderStatusInput, type StoreOrder } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<OrderStatusInput, StoreOrder>({
  schema: orderStatusSchema,
  source: "body",
  handler: async ({ request, db, identity, input, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "orders");
    if (!params.id) throw badRequest("Buyurtma ko'rsatilmagan.");
    return setOrderStatus(db, shopId, params.id, input.status, identity.userId);
  },
});

export const OPTIONS = PATCH;
