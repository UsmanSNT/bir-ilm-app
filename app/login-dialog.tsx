"use client";

import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { LOGIN_RESULT_EVENT, nativeAuth, type LoginFailure } from "@/lib/api/native-auth";
import { loadTelegramLogin, openTelegramLogin } from "@/lib/telegram-login";
import { forgetTelegramLogin, pendingTelegramLogin } from "@/lib/api/telegram-login";
import type { AuthIntent, Viewer } from "@/shared/contract";
import PasswordAuth, { type AuthMode } from "./password-auth";
import { TelegramWaiting, useTelegramLogin } from "./telegram-login";
import { TwoFactorForm } from "./two-factor";

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6.1C12.3 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
      <path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.8-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.7-4.1-13.6-9.8l-7.8 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

function TelegramMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill="#2AABEE" />
      <path fill="#fff" d="M10.9 23.7c7-3 11.7-5.1 14-6 6.700-2.800 8.100-3.300 9-3.300.2 0 .6 0 .9.300.2.200.3.500.3.700v.8c-.4 3.800-1.900 13-2.700 17.200-.3 1.800-1 2.400-1.600 2.500-1.400.1-2.400-.9-3.700-1.800-2.100-1.400-3.200-2.200-5.200-3.500-2.300-1.500-.8-2.400.5-3.700.3-.4 6.300-5.800 6.400-6.300 0-.1 0-.3-.1-.4-.2-.1-.4-.1-.5-.1-.2 0-3.600 2.300-10.200 6.700-1 .7-1.800 1-2.600 1-.9 0-2.500-.5-3.700-.9-1.500-.5-2.700-.7-2.600-1.600.1-.5.700-1 1.800-1.600z" />
    </svg>
  );
}

/** Google | Telegram: ikkala yorliqda ham forma ostida, yonma-yon. */
function SocialLogin({ viewer, intent, onUnregistered, onTwoFactor }: {
  viewer: Viewer;
  intent: AuthIntent;
  onUnregistered: (message: string) => void;
  onTwoFactor: (challenge: string) => void;
}) {
  const { google, telegramBot, telegramBotId } = viewer.loginProviders;
  const native = nativeAuth();
  const [busy, setBusy] = useState(false);

  // Skript oldindan yuklanadi: tasdiqlash oynasi bosish paytida darhol ochilmasa, brauzer uni bloklaydi.
  useEffect(() => {
    if (telegramBotId && !native) loadTelegramLogin();
  }, [telegramBotId, native]);

  const telegram = useTelegramLogin({
    intent,
    onUnregistered,
    onTwoFactor,
    // Javob kutilgach brauzer yangi oynani bloklashi mumkin — saytda sahifaning o'zi o'tadi.
    onUnavailable: () => (native ? void start("telegram") : location.assign(`/api/auth/telegram?intent=${intent}`)),
  });

  const start = async (provider: "google" | "telegram") => {
    if (!native) {
      if (provider === "google") location.assign(`/api/auth/google?intent=${intent}`);
      else openTelegramLogin(telegramBotId, intent);
      return;
    }
    setBusy(true);
    try {
      await native.login(provider, intent);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Kirishni boshlab bo'lmadi.");
    } finally {
      setBusy(false);
    }
  };
  const action = intent === "register" ? "orqali ro‘yxatdan o‘tish" : "orqali kirish";

  if (!google && !telegramBot) return null;

  return (
    <div className="auth-social">
      <p className="login-or"><span>yoki</span></p>
      {telegram.login && (
        <TelegramWaiting login={telegram.login} onCancel={telegram.cancel} onFallback={() => { telegram.cancel(); void start("telegram"); }} />
      )}
      {telegram.error && <p className="pw-error" role="alert">{telegram.error}</p>}
      {!telegram.login && <div className="auth-social-row">
        {google && (
          <button type="button" className="auth-btn" disabled={busy} aria-label={`Google ${action}`} onClick={() => void start("google")}>
            <GoogleMark /> Google
          </button>
        )}
        {telegramBot && (
          <button type="button" className="auth-btn" disabled={busy || telegram.busy} aria-label={`Telegram ${action}`} onClick={() => void telegram.begin()}>
            <TelegramMark /> Telegram
          </button>
        )}
      </div>}
    </div>
  );
}

const HEADINGS: Record<AuthMode, { title: string; sub: string }> = {
  login: { title: "Xush kelibsiz", sub: "Mutolaangiz va do‘stlaringiz sizni kutmoqda." },
  register: { title: "Bir Ilm’ga qo‘shiling", sub: "Bir hafta. Bir kitob. Bir qadam oldinga." },
  forgot: { title: "Parolni tiklash", sub: "Emailingizni yozing — tiklash havolasini yuboramiz." },
};

/**
 * Oyna ichidagi qism. DialogContent yopilganda o'chiriladi, shuning uchun har ochilishda
 * rejim boshidan (`initialMode`) boshlanadi — «Parolni tiklash» holati qolib ketmaydi.
 */
function LoginPanel({ viewer, initialMode, initialNotice }: { viewer: Viewer; initialMode: AuthMode; initialNotice: string }) {
  const [mode, setMode] = useState<AuthMode>(() => pendingTelegramLogin()?.intent ?? initialMode);
  const [challenge, setChallenge] = useState<string | null>(null);
  const [notice, setNotice] = useState(initialNotice);
  const heading = HEADINGS[mode];
  const switchTo = (next: AuthMode) => {
    forgetTelegramLogin(); // boshqa yorliqda boshlangan Telegram so'rovi bu yerda davom etmasin
    setMode(next);
    setNotice("");
  };

  // Ilovada Google/Telegram brauzerda tugaydi; muvaffaqiyatsiz bo'lsa ilova shu hodisani yuboradi.
  useEffect(() => {
    const onResult = (event: Event) => {
      const { message, unregistered } = (event as CustomEvent<LoginFailure>).detail;
      if (!unregistered) return void toast.error(message);
      setMode("register");
      setNotice(message);
    };
    window.addEventListener(LOGIN_RESULT_EVENT, onResult);
    return () => window.removeEventListener(LOGIN_RESULT_EVENT, onResult);
  }, []);

  return (
    <div className="auth-panel">
      {/* eslint-disable-next-line @next/next/no-img-element -- kichik statik belgi, optimizatsiya shart emas */}
      <img className="auth-logo" src="/assets/bir-ilm-mark.webp" alt="" width={72} height={72} />
      <DialogTitle className="auth-title">{heading.title}</DialogTitle>
      <DialogDescription className="auth-sub">{heading.sub}</DialogDescription>

      {!challenge && mode !== "forgot" && (
        <div className="auth-tabs" role="tablist" aria-label="Kirish turi">
          <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => switchTo("login")}>Kirish</button>
          <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => switchTo("register")}>Ro‘yxatdan o‘tish</button>
        </div>
      )}
      {notice && <p className="auth-notice" role="status"><Info size={18} aria-hidden="true" />{notice}</p>}

      {challenge ? <TwoFactorForm challenge={challenge} onBack={() => setChallenge(null)} /> : (
        <PasswordAuth canReset={viewer.loginProviders.passwordReset} mode={mode} onModeChange={switchTo}>
          {mode !== "forgot" && (
            <SocialLogin
              key={mode}
              viewer={viewer}
              intent={mode}
              onTwoFactor={setChallenge}
              onUnregistered={(message) => { switchTo("register"); setNotice(message); }}
            />
          )}
        </PasswordAuth>
      )}
    </div>
  );
}

/** Kirish oynasi — barcha joylarda yagona. Asosiy sahifa tarkibiga aralashmaydi; ochiladi/yopiladi. */
export function LoginDialog({ viewer, open, onOpenChange, initialMode = "login", notice = "" }: {
  viewer: Viewer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: Exclude<AuthMode, "forgot">;
  /** Oyna ochilganda ko'rinadigan izoh (masalan, hisob hali ro'yxatdan o'tmagan). */
  notice?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="auth-dialog auth-login" onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}>
        <LoginPanel viewer={viewer} initialMode={initialMode} initialNotice={notice} />
      </DialogContent>
    </Dialog>
  );
}
