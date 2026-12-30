/** Kirish so'rovini boshlagan qurilma natijani so'raydi: hali tasdiqlanmagan, sessiya yoki xavfsizlik kodi kerak. */
import { defineRoute } from "@/server/http/handler";
import { ApiException, badRequest } from "@/server/http/errors";
import { issueSession } from "@/server/auth/issue-session";
import { clientIp, isLinkRateLimited, recordLinkFailure } from "@/server/auth/link-codes";
import { unregisteredMessage } from "@/server/auth/login-flow";
import { takeTelegramLogin } from "@/server/auth/telegram-login";
import { startChallenge } from "@/server/auth/two-factor";
import { isProviderRegistered, signInWithProvider } from "@/server/services/accounts";
import { finishTelegramLoginSchema, type FinishTelegramLoginInput, type TelegramLoginResult } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<FinishTelegramLoginInput, TelegramLoginResult>({
  schema: finishTelegramLoginSchema,
  source: "body",
  handler: async (ctx) => {
    const { db, identity, input, request } = ctx;
    const ip = clientIp(request);
    if (isLinkRateLimited(ip)) throw new ApiException("rate_limited", "Urinishlar ko'p bo'ldi. 10 daqiqadan keyin qayta urining.", 429);
    const login = await takeTelegramLogin(db, identity.userId, input.code, input.verifier);
    if (login.state === "waiting") return { waiting: true };
    if (login.state === "foreign") recordLinkFailure(ip);
    if (login.state !== "approved") throw badRequest("Kirish bekor qilingan yoki muddati tugagan. Qayta urinib ko'ring.");

    if (login.intent === "login" && !(await isProviderRegistered(db, login.profile))) return { unregistered: unregisteredMessage("telegram") };
    const userId = await signInWithProvider(db, identity.userId, login.profile);
    return (await startChallenge(db, userId)) ?? issueSession(ctx, userId, input.wantToken);
  },
});

export const OPTIONS = POST;
