/** Do'kon sozlamalari (to'lov rekvizitlari, yetkazish, ish vaqti, avtojavob) — Bir Ilm sozlamalaridan alohida. Egasi/menejeri. */
import { defineRoute } from "@/server/http/handler";
import { getStoreSettings, saveStoreSettings } from "@/server/services/store-settings";
import { requireStore } from "@/server/services/store-staff";
import { storeSettingsSchema, type StoreSettings } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, StoreSettings>({
  handler: async ({ db, identity }) => {
    // Rekvizitlarni operator ham ko'radi (chatga yuborish uchun), o'zgartirish — faqat egasi/menejeri.
    await requireStore(db, identity.userId, "chat");
    return getStoreSettings(db);
  },
});

export const PUT = defineRoute<StoreSettings, StoreSettings>({
  schema: storeSettingsSchema,
  source: "body",
  handler: async ({ db, identity, input }) => {
    await requireStore(db, identity.userId, "settings");
    return saveStoreSettings(db, input);
  },
});

export const OPTIONS = GET;
