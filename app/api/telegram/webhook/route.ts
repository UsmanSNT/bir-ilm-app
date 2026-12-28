/** Telegram bot xabarlari (server/services/telegram-bot.ts shu manzilni o'zi ulaydi). Maxfiy sarlavhasiz so'rov rad etiladi. */
import { tryGetDb } from "@/server/db/client";
import { loginConfig, safeEqual } from "@/server/auth/providers";
import { handleTelegramUpdate, telegramUpdateSchema } from "@/server/auth/telegram-login";
import { TELEGRAM_SECRET_HEADER, webhookSecret } from "@/server/services/telegram-bot";

export const runtime = "edge";

export async function POST(request: Request): Promise<Response> {
  const { telegram } = loginConfig(request);
  const secret = request.headers.get(TELEGRAM_SECRET_HEADER) ?? "";
  if (!telegram || !safeEqual(secret, await webhookSecret(telegram.token))) return new Response(null, { status: 404 });

  const update = telegramUpdateSchema.safeParse(await request.json().catch(() => null));
  // Bizga kerak bo'lmagan turdagi yangilik: 200 qaytmasa, Telegram uni qayta-qayta yuboradi.
  if (!update.success) return new Response(null, { status: 200 });
  const db = await tryGetDb();
  if (!db) return new Response(null, { status: 503 });
  await handleTelegramUpdate(db, telegram.token, update.data);
  return new Response(null, { status: 200 });
}
