"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Send } from "lucide-react";
import { isTwoFactorPending } from "@/lib/api/auth-client";
import { checkTelegramLogin, forgetTelegramLogin, pendingTelegramLogin, startTelegramLogin, TelegramBotUnavailable, type PendingTelegramLogin } from "@/lib/api/telegram-login";
import { finishLogin } from "./password-auth";

const POLL_MS = 2_000;

/**
 * Telegram bilan kirish: bot ochiladi, foydalanuvchi ekrandagi raqamni tanlaydi va shu sahifa o'zi kirib oladi.
 * Bot ishlamasa yoki Telegram ochilmasa — `fallback` (Telegram'ning brauzerdagi sahifasi).
 */
export function TelegramLogin({ verb, fallback, onTwoFactor }: {
  verb: string;
  fallback: ReactNode;
  /** Hisobda xavfsizlik kodi bor: uni so'rash oynasi tashqarida. */
  onTwoFactor: (challenge: string) => void;
}) {
  const [login, setLogin] = useState<PendingTelegramLogin | null>(pendingTelegramLogin);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [useFallback, setUseFallback] = useState(false);
  const twoFactor = useRef(onTwoFactor);
  useEffect(() => { twoFactor.current = onTwoFactor; });

  // Oyna yopilsa kirish bekor bo'ladi: sahifa keyin o'zi boshqa hisobga o'tib ketmasin.
  useEffect(() => () => forgetTelegramLogin(), []);

  useEffect(() => {
    if (!login) return;
    let alive = true;
    let asking = false;
    const stop = (message: string) => { setLogin(null); setError(message); };
    const check = async () => {
      if (asking || !alive) return;
      if (Date.parse(login.expiresAt) <= Date.now()) { forgetTelegramLogin(); stop("Vaqt tugadi. Qayta bosing."); return; }
      asking = true;
      try {
        const result = await checkTelegramLogin(login);
        if (!alive || !result) return;
        alive = false;
        if (isTwoFactorPending(result)) twoFactor.current(result.challenge);
        else await finishLogin(result);
      } catch (e) {
        if (alive) stop(e instanceof Error ? e.message : "Kirib bo‘lmadi.");
      } finally {
        asking = false;
      }
    };
    const timer = setInterval(() => void check(), POLL_MS);
    // Telegram'dan qaytilganda taymerni kutmasdan tekshiriladi.
    const onBack = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onBack);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [login]);

  async function begin() {
    setBusy(true);
    setError("");
    try {
      setLogin(await startTelegramLogin());
    } catch (e) {
      if (e instanceof TelegramBotUnavailable) setUseFallback(true);
      else setError(e instanceof TypeError ? "Internet aloqasini tekshiring." : e instanceof Error ? e.message : "Kirishni boshlab bo‘lmadi.");
    } finally {
      setBusy(false);
    }
  }

  const cancel = () => { forgetTelegramLogin(); setLogin(null); };

  if (useFallback) return fallback;
  if (!login) {
    return (
      <>
        <button type="button" className="auth-btn auth-btn-telegram" disabled={busy} onClick={() => void begin()}>
          <Send size={18} aria-hidden="true" /> Telegram {verb}
        </button>
        {error && <p className="pw-error" role="alert">{error}</p>}
      </>
    );
  }
  return (
    <section className="tg-login" aria-label="Telegram bilan kirish">
      <p>Telegram’da <b>Start</b> tugmasini bosing, so‘ng shu raqamni tanlang:</p>
      <strong className="tg-login-number">{login.number}</strong>
      <a className="auth-btn auth-btn-telegram" href={login.url} target="_blank" rel="noopener noreferrer">
        <Send size={18} aria-hidden="true" /> Telegramni ochish
      </a>
      <small role="status">Tasdiqlashingiz kutilmoqda. Tasdiqlagach shu yerga qayting.</small>
      <div className="pw-links">
        <button type="button" onClick={cancel}>Bekor qilish</button>
        <button type="button" onClick={() => { cancel(); setUseFallback(true); }}>Telegram ochilmayaptimi?</button>
      </div>
    </section>
  );
}
