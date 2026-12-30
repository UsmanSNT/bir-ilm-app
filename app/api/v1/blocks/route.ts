/** Bloklangan kitobxonlar: ro'yxat, bloklash va blokdan chiqarish. */
import { defineRoute } from "@/server/http/handler";
import { listBlocked, setBlocked } from "@/server/services/user-blocks";
import { blockUserSchema, type BlockedUser, type BlockUserInput } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: BlockedUser[] }>({
  handler: async ({ db, identity }) => ({ items: await listBlocked(db, identity.userId) }),
});

export const PUT = defineRoute<BlockUserInput, { items: BlockedUser[] }>({
  schema: blockUserSchema,
  source: "body",
  handler: async ({ db, identity, input }) => ({ items: await setBlocked(db, identity.userId, input) }),
});

export const OPTIONS = GET;
