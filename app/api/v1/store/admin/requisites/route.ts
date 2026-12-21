/** Xaridorga to'lov rekvizitlari kartasini yuborish (do'kon sozlamalaridan; buyurtma bo'lsa summasi bilan). */
import { defineRoute } from "@/server/http/handler";
import { sendRequisites } from "@/server/services/store-chat";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { conversationRefSchema, type ConversationRef, type StoreMessage } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<ConversationRef, StoreMessage>({
  schema: conversationRefSchema,
  source: "body",
  status: 201,
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    return sendRequisites(db, shopId, identity.userId, input.userId, input.orderId ?? null);
  },
});

export const OPTIONS = POST;
