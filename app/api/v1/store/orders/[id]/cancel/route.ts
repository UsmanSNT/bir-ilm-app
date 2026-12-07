/** Xaridor o'z buyurtmasini bekor qiladi (to'lov tasdiqlanguncha). */
import { defineRoute } from "@/server/http/handler";
import { cancelOwnOrder } from "@/server/services/store";
import type { StoreOrder } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<undefined, StoreOrder>({
  handler: async ({ db, identity, params }) => cancelOwnOrder(db, identity.userId, params.id),
});

export const OPTIONS = POST;
