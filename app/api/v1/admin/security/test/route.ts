/** Admin: o'ziga sinov xabari (Telegram/email ishlashini tekshirish). */
import { limitAttempt } from "@/server/auth/passwords";
import { defineRoute } from "@/server/http/handler";
import { requireRole } from "@/server/services/roles";
import { sendTestAlert } from "@/server/services/security";

export const runtime = "edge";

export const POST = defineRoute<undefined, { sent: number }>({
  handler: async ({ db, identity }) => {
    await requireRole(db, identity.userId, ["admin"]);
    limitAttempt("security", [`alert-test:${identity.userId}`]);
    return { sent: await sendTestAlert(db, identity.userId) };
  },
});

export const OPTIONS = POST;
