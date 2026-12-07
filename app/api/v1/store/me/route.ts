/** Joriy foydalanuvchining do'kondagi roli va huquqlari (Bir Ilm rolidan mustaqil). */
import { defineRoute } from "@/server/http/handler";
import { getStoreMe } from "@/server/services/store-staff";
import type { StoreMe } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, StoreMe>({
  handler: async ({ db, identity }) => getStoreMe(db, identity.userId),
});

export const OPTIONS = GET;
