/** Bot orqali Telegram bilan kirishni boshlash: bot havolasi va ekranda ko'rsatiladigan raqam. */
import { defineRoute } from "@/server/http/handler";
import { ApiException, badRequest } from "@/server/http/errors";
import { clientIp } from "@/server/auth/link-codes";
import { limitAttempt } from "@/server/auth/passwords";
import { loginConfig } from "@/server/auth/providers";
import { createTelegramLogin } from "@/server/auth/telegram-login";
import { ensureUser } from "@/server/services/social";
import { ensureTelegramWebhook } from "@/server/services/telegram-bot";
import { startTelegramLoginSchema, type StartTelegramLoginInput, type TelegramLoginStart } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<StartTelegramLoginInput, TelegramLoginStart>({
  schema: startTelegramLoginSchema,
  source: "body",
  status: 201,
  handler: async ({ db, identity, input, request }) => {
    const { telegram, publicUrl } = loginConfig(request);
    if (!telegram) throw badRequest("Telegram orqali kirish hali sozlanmagan.");
    limitAttempt("telegram", [`ip:${clientIp(request)}`]);
    if (!(await ensureTelegramWebhook(telegram.token, publicUrl))) {
      throw new ApiException("unavailable", "Bot hozir javob bermayapti.", 503);
    }
    await ensureUser(db, identity.userId);
    const { code, number, expiresAt } = await createTelegramLogin(db, identity.userId, input.challenge, identity.platform, input.intent);
    return { code, number, expiresAt, url: `https://t.me/${telegram.username}?start=${code}` };
  },
});

export const OPTIONS = POST;
