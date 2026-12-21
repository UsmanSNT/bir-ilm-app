/** Chat uchun tezkor javob shablonlari: ro'yxat (har bir xodim) va qo'shish (egasi/menejeri). */
import { defineRoute } from "@/server/http/handler";
import { addQuickReply, listQuickReplies } from "@/server/services/store-settings";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { quickReplySchema, type QuickReply, type QuickReplyInput } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: QuickReply[] }>({
  handler: async ({ request, db, identity }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    return { items: await listQuickReplies(db, shopId) };
  },
});

export const POST = defineRoute<QuickReplyInput, { items: QuickReply[] }>({
  schema: quickReplySchema,
  source: "body",
  status: 201,
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "settings");
    return { items: await addQuickReply(db, shopId, input) };
  },
});

export const OPTIONS = GET;
