/**
 * Saytda Telegram bilan kirish: rasmiy vidjet skriptining `Telegram.Login.auth` funksiyasi orqali.
 *
 * Vidjetning tayyor tugmasi iframe — uni dizaynga moslab bo'lmaydi. Bu funksiya esa o'zimizning
 * tugmamizdan o'sha tasdiqlash oynasini ochadi va xuddi shu imzolangan ma'lumotni qaytaradi;
 * imzo avvalgidek serverda (`/api/auth/telegram/callback`) tekshiriladi.
 */
import type { AuthIntent } from "@/shared/contract";

const SCRIPT_URL = "https://telegram.org/js/telegram-widget.js?22";

type TelegramUser = Record<string, string | number>;
type TelegramLogin = { auth(options: { bot_id: string }, done: (user: TelegramUser | false) => void): void };

const telegramLogin = () => (window as { Telegram?: { Login?: TelegramLogin } }).Telegram?.Login;

export function loadTelegramLogin(): void {
  if (telegramLogin() || document.querySelector(`script[src="${SCRIPT_URL}"]`)) return;
  const script = document.createElement("script");
  script.src = SCRIPT_URL;
  script.async = true;
  // Yuklanmasa olib tashlanadi — oyna keyingi ochilganda qayta uriniladi.
  script.onerror = () => script.remove();
  document.head.appendChild(script);
}

/** Bosish hodisasi ichida chaqiriladi. Skript yuklanmagan bo'lsa — rasmiy tugmali sahifa ochiladi. */
export function openTelegramLogin(botId: string | null, intent: AuthIntent): void {
  const login = telegramLogin();
  if (!login || !botId) {
    location.assign(`/api/auth/telegram?intent=${intent}`);
    return;
  }
  login.auth({ bot_id: botId }, (user) => {
    if (!user) return; // foydalanuvchi oynani yopdi
    const params = new URLSearchParams(Object.entries(user).map(([key, value]) => [key, String(value)]));
    params.set("intent", intent);
    location.assign(`/api/auth/telegram/callback?${params}`);
  });
}
