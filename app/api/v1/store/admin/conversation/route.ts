/** Yozishmani xodimga biriktirish yoki «hal qilingan» deb belgilash. */
import { defineRoute } from "@/server/http/handler";
import { patchConversation } from "@/server/services/store-chat";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { conversationPatchSchema, type ConversationPatch } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<ConversationPatch, { assigneeId: string | null; resolved: boolean }>({
  schema: conversationPatchSchema,
  source: "body",
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    return patchConversation(db, shopId, input);
  },
});

export const OPTIONS = PATCH;
