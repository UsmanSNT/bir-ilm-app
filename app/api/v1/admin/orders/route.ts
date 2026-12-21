/** Do'kon xodimi (Bir Ilm rolidan mustaqil): do'kon buyurtmalari (holat bo'yicha filtr). */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { listAllOrders } from "@/server/services/store";
import { ORDER_STATUSES, type StoreOrder } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({ status: z.enum(ORDER_STATUSES).optional() });
type Query = z.infer<typeof querySchema>;

export const GET = defineRoute<Query, { items: StoreOrder[] }>({
  schema: querySchema,
  source: "query",
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "orders");
    return { items: await listAllOrders(db, shopId, input.status) };
  },
});

export const OPTIONS = GET;
