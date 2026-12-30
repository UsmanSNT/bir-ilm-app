/**
 * Bot orqali Telegram bilan kirish: qurilma tomoni (server/auth/telegram-login.ts).
 *
 * Telegram ochilganda telefon ilovani xotiradan chiqarib yuborishi mumkin, shuning uchun boshlangan so'rov
 * qurilmada saqlanadi va qaytganda davom etadi. U 10 daqiqa yashaydi va bir marta ishlatiladi.
 */
import type { AuthIntent, TelegramLoginResult, TelegramLoginStart } from "@/shared/contract";
import { API_PREFIX } from "./config";
import { nativeAuth } from "./native-auth";

export type PendingTelegramLogin = TelegramLoginStart & { verifier: string; intent: AuthIntent };

const KEY = "birilm:telegram-login";

/** Bot hozir ishlamayapti: chaqiruvchi eski usulga (Telegram sahifasi) o'tadi. */
export class TelegramBotUnavailable extends Error {}
/** So'rov bekor qilingan yoki eskirgan — qaytadan boshlash kerak. */
export class TelegramLoginEnded extends Error {}

const hex = (bytes: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

async function post<T>(path: string, body: unknown): Promise<{ status: number; data?: T; message?: string }> {
  const res = await fetch(`${API_PREFIX}/auth/telegram-login${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await res.json().catch(() => ({}))) as { data?: T; error?: { message?: string } };
  return { status: res.status, data: res.ok ? payload.data : undefined, message: payload.error?.message };
}

export function pendingTelegramLogin(): PendingTelegramLogin | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as PendingTelegramLogin | null;
    return saved && Date.parse(saved.expiresAt) > Date.now() ? saved : null;
  } catch {
    return null;
  }
}

export function forgetTelegramLogin(): void {
  try { localStorage.removeItem(KEY); } catch { /* shaxsiy rejim */ }
}

export async function startTelegramLogin(intent: AuthIntent): Promise<PendingTelegramLogin> {
  const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const { status, data, message } = await post<TelegramLoginStart>("", { challenge, intent });
  if (!data) {
    if (status === 429) throw new Error(message);
    throw new TelegramBotUnavailable(message);
  }
  const pending = { ...data, verifier, intent };
  try { localStorage.setItem(KEY, JSON.stringify(pending)); } catch { /* shaxsiy rejim: sahifa yopilmaguncha ishlaydi */ }
  return pending;
}

/** `null` — hali tasdiqlanmagan. Tarmoq xatosi va serverning vaqtinchalik xatosi — keyingi so'rovgacha kutiladi. */
export async function checkTelegramLogin(login: PendingTelegramLogin): Promise<Exclude<TelegramLoginResult, { waiting: true }> | null> {
  const result = await post<TelegramLoginResult>("/redeem", { code: login.code, verifier: login.verifier, wantToken: Boolean(nativeAuth()) }).catch(() => null);
  if (result?.data) {
    if ("waiting" in result.data) return null;
    forgetTelegramLogin();
    return result.data;
  }
  if (result && result.status >= 400 && result.status < 500) {
    forgetTelegramLogin();
    throw new TelegramLoginEnded(result.message ?? "Kirish tugallanmadi. Qayta urinib ko‘ring.");
  }
  return null;
}
