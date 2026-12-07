/** Chat uchun tezkor javob shablonlari: ro'yxat (har bir xodim) va qo'shish (egasi/menejeri). */
import { defineRoute } from "@/server/http/handler";
import { addQuickReply, listQuickReplies } from "@/server/services/store-settings";
import { requireStore } from "@/server/services/store-staff";
import { quickReplySchema, type QuickReply, type QuickReplyInput } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: QuickReply[] }>({
  handler: async ({ db, identity }) => {
    await requireStore(db, identity.userId, "chat");
    return { items: await listQuickReplies(db) };
  },
});

export const POST = defineRoute<QuickReplyInput, { items: QuickReply[] }>({
  schema: quickReplySchema,
  source: "body",
  status: 201,
  handler: async ({ db, identity, input }) => {
    await requireStore(db, identity.userId, "settings");
    return { items: await addQuickReply(db, input) };
  },
});

export const OPTIONS = GET;
