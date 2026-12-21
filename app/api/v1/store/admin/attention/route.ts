/** Do'kon ichidagi nishonlar uchun: yangi buyurtmalar, javobsiz yozishmalar, tekshiriladigan cheklar. Faqat xodimlarga. */
import { defineRoute } from "@/server/http/handler";
import { storeAttention } from "@/server/services/store-chat";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import type { StoreAttention } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, StoreAttention>({
  handler: async ({ request, db, identity }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    return storeAttention(db, shopId, identity.userId);
  },
});

export const OPTIONS = GET;
