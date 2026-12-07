/** Yozishmani xodimga biriktirish yoki «hal qilingan» deb belgilash. */
import { defineRoute } from "@/server/http/handler";
import { patchConversation } from "@/server/services/store-chat";
import { requireStore } from "@/server/services/store-staff";
import { conversationPatchSchema, type ConversationPatch } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<ConversationPatch, { assigneeId: string | null; resolved: boolean }>({
  schema: conversationPatchSchema,
  source: "body",
  handler: async ({ db, identity, input }) => {
    await requireStore(db, identity.userId, "chat");
    return patchConversation(db, input);
  },
});

export const OPTIONS = PATCH;
