/** Xaridorga to'lov rekvizitlari kartasini yuborish (do'kon sozlamalaridan; buyurtma bo'lsa summasi bilan). */
import { defineRoute } from "@/server/http/handler";
import { sendRequisites } from "@/server/services/store-chat";
import { requireStore } from "@/server/services/store-staff";
import { conversationRefSchema, type ConversationRef, type StoreMessage } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<ConversationRef, StoreMessage>({
  schema: conversationRefSchema,
  source: "body",
  status: 201,
  handler: async ({ db, identity, input }) => {
    await requireStore(db, identity.userId, "chat");
    return sendRequisites(db, identity.userId, input.userId, input.orderId ?? null);
  },
});

export const OPTIONS = POST;
