/** Do'kon xodimi (Bir Ilm rolidan mustaqil): buyurtma holatini o'zgartirish. */
import { defineRoute } from "@/server/http/handler";
import { badRequest } from "@/server/http/errors";
import { requireStore } from "@/server/services/store-staff";
import { setOrderStatus } from "@/server/services/store";
import { orderStatusSchema, type OrderStatusInput, type StoreOrder } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<OrderStatusInput, StoreOrder>({
  schema: orderStatusSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => {
    await requireStore(db, identity.userId, "orders");
    if (!params.id) throw badRequest("Buyurtma ko'rsatilmagan.");
    return setOrderStatus(db, params.id, input.status, identity.userId);
  },
});

export const OPTIONS = PATCH;
