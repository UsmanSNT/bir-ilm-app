/** Hisobni butunlay o'chirish (egasi o'zi). Shundan keyin sessiya yopiladi. */
import { defineRoute } from "@/server/http/handler";
import { clearSessionCookie } from "@/server/auth/identity";
import { clientIp } from "@/server/auth/link-codes";
import { limitAttempt } from "@/server/auth/passwords";
import { deleteOwnAccount } from "@/server/services/account-delete";
import { deleteAccountSchema, type DeleteAccountInput } from "@/shared/contract";

export const runtime = "edge";

export const DELETE = defineRoute<DeleteAccountInput, { deleted: true }>({
  schema: deleteAccountSchema,
  source: "body",
  handler: async ({ db, identity, input, request, responseHeaders }) => {
    limitAttempt("login", [`ip:${clientIp(request)}`, `user:${identity.userId}`]);
    await deleteOwnAccount(db, identity.userId, input);
    responseHeaders.append("Set-Cookie", clearSessionCookie(request));
    return { deleted: true };
  },
});

export const OPTIONS = DELETE;
