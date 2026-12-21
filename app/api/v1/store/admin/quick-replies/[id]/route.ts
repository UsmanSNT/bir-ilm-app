/** Bitta tezkor javob shabloni: tahrirlash va o'chirish (egasi/menejeri). */
import { defineRoute } from "@/server/http/handler";
import { badRequest } from "@/server/http/errors";
import { deleteQuickReply, updateQuickReply } from "@/server/services/store-settings";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { quickReplySchema, type QuickReply, type QuickReplyInput } from "@/shared/contract";

export const runtime = "edge";

const idOf = (raw: string | undefined) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("Shablon ko‘rsatilmagan.");
  return id;
};

export const PUT = defineRoute<QuickReplyInput, { items: QuickReply[] }>({
  schema: quickReplySchema,
  source: "body",
  handler: async ({ request, db, identity, input, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "settings");
    return { items: await updateQuickReply(db, shopId, idOf(params.id), input) };
  },
});

export const DELETE = defineRoute<undefined, { items: QuickReply[] }>({
  handler: async ({ request, db, identity, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "settings");
    return { items: await deleteQuickReply(db, shopId, idOf(params.id)) };
  },
});

export const OPTIONS = PUT;
