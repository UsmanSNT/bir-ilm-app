import { env } from "cloudflare:workers";

export const AUTH_PROVIDERS = ["google", "facebook", "telegram"] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

export function isAuthProvider(value: string): value is AuthProvider {
  return (AUTH_PROVIDERS as readonly string[]).includes(value);
}

const MIN_SECRET_LENGTH = 32;

export function getAuthSecret(): string | null {
  const secret = env.AUTH_SECRET;
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

function nonEmpty(value: string | undefined): string | null {
  return value && value.trim() ? value.trim() : null;
}

export function googleCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = nonEmpty(env.GOOGLE_CLIENT_ID);
  const clientSecret = nonEmpty(env.GOOGLE_CLIENT_SECRET);
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function facebookCredentials(): { appId: string; appSecret: string } | null {
  const appId = nonEmpty(env.FACEBOOK_APP_ID);
  const appSecret = nonEmpty(env.FACEBOOK_APP_SECRET);
  return appId && appSecret ? { appId, appSecret } : null;
}

export function telegramCredentials(): { botToken: string; botUsername: string } | null {
  const botToken = nonEmpty(env.TELEGRAM_BOT_TOKEN);
  const botUsername = nonEmpty(env.TELEGRAM_BOT_USERNAME)?.replace(/^@/, "") ?? null;
  return botToken && botUsername ? { botToken, botUsername } : null;
}

/** Provider is usable only when its credentials and the session secret are configured. */
export function isProviderEnabled(provider: AuthProvider): boolean {
  if (!getAuthSecret()) return false;
  switch (provider) {
    case "google":
      return googleCredentials() !== null;
    case "facebook":
      return facebookCredentials() !== null;
    case "telegram":
      return telegramCredentials() !== null;
  }
}

/**
 * Public origin used for OAuth redirect URIs. APP_URL wins when set; otherwise the
 * request host is used. Providers only redirect to pre-registered URIs, so a forged
 * Host header can only break the caller's own login flow.
 */
export function appOrigin(headers: Headers): string | null {
  const configured = nonEmpty(env.APP_URL);
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      return null;
    }
  }
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!host) return null;
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const protocol = headers.get("x-forwarded-proto") ?? (isLocal ? "http" : "https");
  if (protocol !== "http" && protocol !== "https") return null;
  return `${protocol}://${host}`;
}
