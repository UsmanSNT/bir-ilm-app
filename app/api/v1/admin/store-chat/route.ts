/** Do'kon xodimi (Bir Ilm rolidan mustaqil): do'kon yozishmalari ro'yxati va o'qilmaganlar soni. */
import { defineRoute } from "@/server/http/handler";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { adminUnreadTotal, listThreads } from "@/server/services/store-chat";
import type { StoreThread } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: StoreThread[]; unread: number }>({
  handler: async ({ request, db, identity }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    const [items, unread] = await Promise.all([listThreads(db, shopId), adminUnreadTotal(db, shopId)]);
    return { items, unread };
  },
});

export const OPTIONS = GET;
