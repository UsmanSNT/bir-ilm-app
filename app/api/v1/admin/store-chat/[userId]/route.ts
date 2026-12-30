/** Do'kon xodimi (Bir Ilm rolidan mustaqil): bitta xaridor yozishmasi (umumiy yoki buyurtma) — o'qish (GET ?after=&order=) va javob yozish (POST). */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { getThreadForAdmin, sendAdminMessage } from "@/server/services/store-chat";
import { storeMessageSchema, type AdminStoreChat, type StoreMessage } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({
  after: z.coerce.number().int().min(0).default(0),
  order: z.string().trim().min(1).max(64).optional(),
});
type Query = z.infer<typeof querySchema>;
const replySchema = storeMessageSchema.pick({ body: true, orderId: true });
type Reply = z.infer<typeof replySchema>;

export const GET = defineRoute<Query, AdminStoreChat>({
  schema: querySchema,
  source: "query",
  handler: async ({ request, db, identity, input, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    return getThreadForAdmin(db, shopId, identity.userId, params.userId, input.after, input.order ?? null);
  },
});

export const POST = defineRoute<Reply, StoreMessage>({
  schema: replySchema,
  source: "body",
  status: 201,
  handler: async ({ request, db, identity, input, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    return sendAdminMessage(db, shopId, identity.userId, params.userId, input.body, input.orderId ?? null);
  },
});

export const OPTIONS = GET;
