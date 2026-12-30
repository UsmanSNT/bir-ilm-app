"use client";

import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { isTwoFactorPending } from "@/lib/api/auth-client";
import { checkTelegramLogin, forgetTelegramLogin, pendingTelegramLogin, startTelegramLogin, TelegramBotUnavailable, type PendingTelegramLogin } from "@/lib/api/telegram-login";
import type { AuthIntent } from "@/shared/contract";
import { finishLogin } from "./password-auth";

const POLL_MS = 2_000;

/**
 * Telegram bilan kirish: bot ochiladi, foydalanuvchi ekrandagi raqamni tanlaydi va shu sahifa o'zi kirib oladi.
 * Tugma kirish oynasida (`login-dialog.tsx`), kutish ko'rinishi — `TelegramWaiting`.
 */
export function useTelegramLogin({ intent, onUnavailable, onUnregistered, onTwoFactor }: {
  intent: AuthIntent;
  /** Bot ishlamayapti — Telegram'ning brauzerdagi sahifasiga o'tiladi. */
  onUnavailable: () => void;
  /** «Kirish» yorlig'ida hali ro'yxatdan o'tmagan Telegram hisobi. */
  onUnregistered: (message: string) => void;
  /** Hisobda xavfsizlik kodi bor: uni so'rash oynasi tashqarida. */
  onTwoFactor: (challenge: string) => void;
}) {
  const [login, setLogin] = useState<PendingTelegramLogin | null>(pendingTelegramLogin);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const handlers = useRef({ onUnavailable, onUnregistered, onTwoFactor });
  useEffect(() => { handlers.current = { onUnavailable, onUnregistered, onTwoFactor }; });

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
        if ("unregistered" in result) handlers.current.onUnregistered(result.unregistered);
        else if (isTwoFactorPending(result)) handlers.current.onTwoFactor(result.challenge);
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
      setLogin(await startTelegramLogin(intent));
    } catch (e) {
      if (e instanceof TelegramBotUnavailable) handlers.current.onUnavailable();
      else setError(e instanceof TypeError ? "Internet aloqasini tekshiring." : e instanceof Error ? e.message : "Kirishni boshlab bo‘lmadi.");
    } finally {
      setBusy(false);
    }
  }

  const cancel = () => { forgetTelegramLogin(); setLogin(null); };
  return { login, busy, error, begin, cancel };
}

/** Bot ochilib, raqam tanlanishi kutilmoqda. */
export function TelegramWaiting({ login, onCancel, onFallback }: { login: PendingTelegramLogin; onCancel: () => void; onFallback: () => void }) {
  const panel = useRef<HTMLElement>(null);
  // Telefonda oyna formadan pastda ochiladi — raqam va tugma darhol ko'rinsin.
  useEffect(() => { panel.current?.scrollIntoView({ block: "end" }); }, []);
  return (
    <section ref={panel} className="tg-login" aria-label="Telegram bilan kirish">
      <p>Telegram’da <b>Start</b> tugmasini bosing, so‘ng shu raqamni tanlang:</p>
      <strong className="tg-login-number">{login.number}</strong>
      <a className="auth-btn" href={login.url} target="_blank" rel="noopener noreferrer">
        <Send size={18} aria-hidden="true" /> Telegramni ochish
      </a>
      <small role="status">Tasdiqlashingiz kutilmoqda. Tasdiqlagach shu yerga qayting.</small>
      <div className="pw-links">
        <button type="button" onClick={onCancel}>Bekor qilish</button>
        <button type="button" onClick={onFallback}>Telegram ochilmayaptimi?</button>
      </div>
    </section>
  );
}
