"use client";

import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { LOGIN_RESULT_EVENT, nativeAuth } from "@/lib/api/native-auth";
import type { Viewer } from "@/shared/contract";
import PasswordAuth, { type AuthMode } from "./password-auth";
import { TelegramLogin } from "./telegram-login";
import { TwoFactorForm } from "./two-factor";

function TelegramButton({ bot }: { bot: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    // Telegram'ning rasmiy vidjeti: bosilganda Telegram tasdiqlaydi va /api/auth/telegram/callback ga qaytaradi.
    // Vidjet iframe — uni CSS bilan o'zgartirib bo'lmaydi, shuning uchun o'z konteynerida markazlanadi.
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", bot);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "12");
    script.setAttribute("data-auth-url", `${location.origin}/api/auth/telegram/callback`);
    el.appendChild(script);
    return () => {
      el.innerHTML = "";
    };
  }, [bot]);
  return <div ref={host} className="login-telegram" />;
}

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

function SocialLogin({ viewer, mode, onTwoFactor }: { viewer: Viewer; mode: AuthMode; onTwoFactor: (challenge: string) => void }) {
  const { google, telegramBot } = viewer.loginProviders;
  const native = nativeAuth();
  const [busy, setBusy] = useState(false);

  // Ilovada kirish brauzerda tugaydi; xato bo'lsa ilova shu hodisani yuboradi.
  useEffect(() => {
    const onResult = (event: Event) => {
      setBusy(false);
      toast.error(String((event as CustomEvent<string>).detail));
    };
    window.addEventListener(LOGIN_RESULT_EVENT, onResult);
    return () => window.removeEventListener(LOGIN_RESULT_EVENT, onResult);
  }, []);

  const startNative = async (provider: "google" | "telegram") => {
    if (!native) return;
    setBusy(true);
    try {
      await native.login(provider);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Kirishni boshlab bo'lmadi.");
    } finally {
      setBusy(false);
    }
  };

  if (!google && !telegramBot) return null;
  // Google/Telegram bilan birinchi kirishda hisob avtomatik ochiladi — ikkala yorliqda ham bir xil.
  const verb = mode === "register" ? "orqali ro‘yxatdan o‘tish" : "bilan kirish";

  return (
    <>
      <div className="auth-social">
        {telegramBot && (
          <TelegramLogin
            verb={verb}
            onTwoFactor={onTwoFactor}
            fallback={native ? (
              <button type="button" className="auth-btn auth-btn-telegram" disabled={busy} onClick={() => void startNative("telegram")}>
                <Send size={18} aria-hidden="true" /> Telegram sahifasi orqali
              </button>
            ) : (
              <div className="auth-telegram-slot" aria-label={`Telegram ${verb}`}>
                <TelegramButton bot={telegramBot} />
              </div>
            )}
          />
        )}
        {google && (
          <a
            className="auth-btn auth-btn-google"
            href="/api/auth/google"
            aria-disabled={busy}
            onClick={native ? (e) => { e.preventDefault(); void startNative("google"); } : undefined}
          >
            <GoogleMark /> Google {verb}
          </a>
        )}
      </div>
      <p className="login-or"><span>yoki email bilan</span></p>
    </>
  );
}

const HEADINGS: Record<AuthMode, { title: string; sub: string }> = {
  login: { title: "Xush kelibsiz", sub: "Mutolaangiz, postlaringiz va do‘stlaringiz sizni kutmoqda." },
  register: { title: "Bir Ilm’ga qo‘shiling", sub: "Bir hafta. Bir kitob. Bir qadam oldinga." },
  forgot: { title: "Parolni tiklash", sub: "Emailingizni yozing — tiklash havolasini yuboramiz." },
};

/**
 * Oyna ichidagi qism. DialogContent yopilganda o'chiriladi, shuning uchun har ochilishda
 * rejim boshidan (`initialMode`) boshlanadi — «Parolni tiklash» holati qolib ketmaydi.
 */
function LoginPanel({ viewer, initialMode, reason }: { viewer: Viewer; initialMode: AuthMode; reason?: string }) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [challenge, setChallenge] = useState<string | null>(null);
  const heading = HEADINGS[mode];

  return (
    <>
      <div className="auth-peshtoq" aria-hidden="true">
        <span className="auth-seal">
          {/* eslint-disable-next-line @next/next/no-img-element -- kichik statik belgi, optimizatsiya shart emas */}
          <img src="/assets/bir-ilm-mark.webp" alt="" width={52} height={52} />
        </span>
      </div>
      <div className="auth-body">
        <DialogTitle className="auth-title">{heading.title}</DialogTitle>
        <DialogDescription className="auth-sub">{(mode !== "forgot" && reason) || heading.sub}</DialogDescription>

        {challenge && <TwoFactorForm challenge={challenge} onBack={() => setChallenge(null)} />}
        {!challenge && mode !== "forgot" && (
          <div className="auth-tabs" role="tablist" aria-label="Kirish turi">
            <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => setMode("login")}>Kirish</button>
            <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => setMode("register")}>Ro‘yxatdan o‘tish</button>
          </div>
        )}

        {!challenge && mode !== "forgot" && <SocialLogin viewer={viewer} mode={mode} onTwoFactor={setChallenge} />}
        {!challenge && <PasswordAuth canReset={viewer.loginProviders.passwordReset} mode={mode} onModeChange={setMode} />}
      </div>
    </>
  );
}

/** Kirish oynasi — barcha joylarda yagona. Asosiy sahifa tarkibiga aralashmaydi; ochiladi/yopiladi. */
export function LoginDialog({ viewer, open, onOpenChange, initialMode = "login", reason }: {
  viewer: Viewer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: Exclude<AuthMode, "forgot">;
  /** Nima uchun kirish kerakligi — oyna sarlavhasi ostida ko'rinadi. */
  reason?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="auth-dialog">
        <LoginPanel viewer={viewer} initialMode={initialMode} reason={reason} />
      </DialogContent>
    </Dialog>
  );
}
