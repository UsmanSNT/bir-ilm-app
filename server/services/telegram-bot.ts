/**
 * Telegram Bot API: so'rov yuborish va bot yangiliklarini (update) saytga keltiradigan webhook.
 *
 * Webhook qo'lda sozlanmaydi: birinchi kerak bo'lganda `<PUBLIC_URL>/api/telegram/webhook` ga o'zi ulanadi. Bot boshqa
 * manzilga ulangan bo'lsa, u o'zgartirilmaydi — chaqiruvchi botsiz usulga o'tadi.
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME, PUBLIC_URL — server/auth/providers.ts
 *   TELEGRAM_API_BASE — faqat sinov uchun (soxta Telegram serveri)
 */
const TIMEOUT_MS = 8_000;
/** Webhook holati shu vaqt ichida qayta so'ralmaydi. */
const RECHECK_MS = 5 * 60_000;
/** Telegram shu muddat ichida yetkaza olmagan bo'lsa, webhook ishlamayapti deb hisoblanadi. */
const BROKEN_MS = 10 * 60_000;
const UPDATES = ["message", "callback_query"];

export const TELEGRAM_WEBHOOK_PATH = "/api/telegram/webhook";
export const TELEGRAM_SECRET_HEADER = "x-telegram-bot-api-secret-token";

const apiBase = () => (process.env.TELEGRAM_API_BASE?.trim() || "https://api.telegram.org").replace(/\/+$/, "");

/** Bot API metodi. Xatoda `null`: token bor manzil logga yozilmaydi. */
export async function telegramCall<T>(token: string, method: string, body: Record<string, unknown> = {}): Promise<T | null> {
  try {
    const res = await fetch(`${apiBase()}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const payload = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
    if (res.ok && payload?.ok) return payload.result as T;
    console.error(`[telegram] ${method}: ${res.status} ${payload?.description ?? ""}`);
  } catch (error) {
    console.error(`[telegram] ${method}: ${(error as Error).name}`);
  }
  return null;
}

/** Webhook siri bot tokenidan hosil qilinadi: alohida sozlama kerak emas, tokenni bilmagan uni topa olmaydi. */
export async function webhookSecret(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`telegram-webhook:${token}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

type WebhookInfo = { url: string; pending_update_count: number; last_error_date?: number; last_error_message?: string; allowed_updates?: string[] };

async function connect(token: string, url: string): Promise<boolean> {
  const info = await telegramCall<WebhookInfo>(token, "getWebhookInfo");
  if (!info) return false;
  if (info.url && info.url !== url) {
    console.error("[telegram] Bot boshqa manzilga ulangan, webhook o'zgartirilmadi.");
    return false;
  }
  if (info.url === url && UPDATES.every((kind) => info.allowed_updates?.includes(kind))) {
    const broken = info.pending_update_count > 0 && info.last_error_date !== undefined && Date.now() - info.last_error_date * 1000 < BROKEN_MS;
    if (broken) console.error(`[telegram] Webhook yetib kelmayapti: ${info.last_error_message ?? "noma'lum xato"}`);
    return !broken;
  }
  return (await telegramCall<boolean>(token, "setWebhook", { url, secret_token: await webhookSecret(token), allowed_updates: UPDATES })) === true;
}

let checked: { key: string; at: number; result: Promise<boolean> } | null = null;

/** Bot xabarlari shu serverga keladimi (kerak bo'lsa ulaydi). `false` — bot orqali kirib bo'lmaydi. */
export function ensureTelegramWebhook(token: string, publicUrl: string, now = Date.now()): Promise<boolean> {
  if (!publicUrl.startsWith("https://")) return Promise.resolve(false);
  const key = `${token} ${publicUrl}`;
  if (checked?.key === key && now - checked.at < RECHECK_MS) return checked.result;
  const result = connect(token, `${publicUrl}${TELEGRAM_WEBHOOK_PATH}`);
  const entry = { key, at: now, result };
  checked = entry;
  // Muvaffaqiyatsiz tekshiruv eslab qolinmaydi: keyingi kirishda qayta uriniladi.
  void result.then((ok) => { if (!ok && checked === entry) checked = null; });
  return result;
}
