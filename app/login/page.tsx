import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { appOrigin, isProviderEnabled, telegramCredentials } from "@/lib/auth/config";
import { getSessionUser } from "@/lib/auth/current-user";
import { TelegramLoginButton } from "./telegram-login-button";

export const metadata: Metadata = {
  title: "Kirish — Bir Ilm",
};

const ERROR_MESSAGES: Record<string, string> = {
  cancelled: "Kirish bekor qilindi.",
  unavailable: "Bu kirish usuli hozircha sozlanmagan.",
  failed: "Kirishda xatolik yuz berdi. Qayta urinib ko'ring.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await getSessionUser()) redirect("/account");

  const { error } = await searchParams;
  const message = error ? (ERROR_MESSAGES[error] ?? ERROR_MESSAGES.failed) : null;
  const origin = appOrigin(await headers());
  const telegram = telegramCredentials();
  const showTelegram = telegram !== null && isProviderEnabled("telegram") && origin !== null;
  const showGoogle = isProviderEnabled("google");
  const showFacebook = isProviderEnabled("facebook");
  const hasAnyProvider = showGoogle || showFacebook || showTelegram;

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="login-title">
        <p className="eyebrow">BIR ILM</p>
        <h1 id="login-title">Kirish</h1>
        <p className="auth-lead">Hisobingiz bilan kiring. Shu email bilan avval kirgan bo&apos;lsangiz, o&apos;sha hisobga ulanasiz.</p>

        {message && <p className="auth-error" role="alert">{message}</p>}

        <div className="auth-providers">
          {/* Full-page navigation is intentional: these routes answer with an external OAuth redirect. */}
          {showGoogle && (
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a className="auth-provider" href="/api/auth/google">
              Google orqali kirish
            </a>
          )}
          {showFacebook && (
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a className="auth-provider" href="/api/auth/facebook">
              Facebook orqali kirish
            </a>
          )}
          {showTelegram && telegram && origin && (
            <TelegramLoginButton
              botUsername={telegram.botUsername}
              authUrl={`${origin}/api/auth/telegram/callback`}
            />
          )}
          {!hasAnyProvider && (
            <p className="auth-lead">Kirish usullari hali sozlanmagan. Administrator bilan bog&apos;laning.</p>
          )}
        </div>
      </section>
    </main>
  );
}
