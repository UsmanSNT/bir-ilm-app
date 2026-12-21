/** Do'kon sozlamalari (to'lov rekvizitlari, yetkazish, ish vaqti, avtojavob) — Bir Ilm sozlamalaridan alohida. Egasi/menejeri. */
import { defineRoute } from "@/server/http/handler";
import { getStoreSettings, saveStoreSettings } from "@/server/services/store-settings";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { storeSettingsSchema, type StoreSettings } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, StoreSettings>({
  handler: async ({ request, db, identity }) => {
    // Rekvizitlarni operator ham ko'radi (chatga yuborish uchun), o'zgartirish — faqat egasi/menejeri.
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    return getStoreSettings(db, shopId);
  },
});

export const PUT = defineRoute<StoreSettings, StoreSettings>({
  schema: storeSettingsSchema,
  source: "body",
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "settings");
    return saveStoreSettings(db, shopId, input);
  },
});

export const OPTIONS = GET;
