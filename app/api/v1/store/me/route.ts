/** Joriy foydalanuvchining do'kondagi roli, huquqlari va xodimi bo'lgan do'konlari. `?shop=` — qaysi do'kon uchun. */
import { defineRoute } from "@/server/http/handler";
import { getStoreMe } from "@/server/services/store-staff";
import type { StoreMe } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, StoreMe>({
  handler: async ({ request, db, identity }) => getStoreMe(db, identity.userId, new URL(request.url).searchParams.get("shop")),
});

export const OPTIONS = GET;
