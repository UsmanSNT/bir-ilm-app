/** Do'kon xodimi (Bir Ilm rolidan mustaqil): do'kon yozishmalari ro'yxati va o'qilmaganlar soni. */
import { defineRoute } from "@/server/http/handler";
import { requireStore } from "@/server/services/store-staff";
import { adminUnreadTotal, listThreads } from "@/server/services/store-chat";
import type { StoreThread } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: StoreThread[]; unread: number }>({
  handler: async ({ db, identity }) => {
    await requireStore(db, identity.userId, "chat");
    const [items, unread] = await Promise.all([listThreads(db), adminUnreadTotal(db)]);
    return { items, unread };
  },
});

export const OPTIONS = GET;
