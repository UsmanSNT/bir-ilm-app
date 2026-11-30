import { env } from "cloudflare:workers";
import { resolveAccountUser } from "./accounts";
import {
  appOrigin,
  facebookCredentials,
  getAuthSecret,
  googleCredentials,
  isProviderEnabled,
  telegramCredentials,
  type AuthProvider,
} from "./config";
import { readCookie, serializeCookie } from "./cookies";
import { randomToken, safeEqual } from "./crypto";
import {
  AuthFlowError,
  facebookAuthorizeUrl,
  facebookProfile,
  googleAuthorizeUrl,
  googleProfile,
  type ProviderProfile,
  verifyTelegramLogin,
} from "./providers";
import { createSessionToken, SESSION_COOKIE, sessionCookie } from "./session";

const OAUTH_STATE_TTL_SECONDS = 600;
const OAUTH_COOKIE_PATH = "/api/auth";

type OAuthRedirectProvider = Exclude<AuthProvider, "telegram">;

function stateCookieName(provider: AuthProvider): string {
  return `bir_oauth_${provider}`;
}

function redirectTo(location: string, status: 302 | 303, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status, headers });
}

function redirectUriFor(origin: string, provider: AuthProvider): string {
  return `${origin}/api/auth/${provider}/callback`;
}

export async function startOAuth(request: Request, provider: OAuthRedirectProvider): Promise<Response> {
  const origin = appOrigin(request.headers);
  if (!origin || !isProviderEnabled(provider)) return redirectTo("/login?error=unavailable", 302);

  const state = randomToken(24);
  const redirectUri = redirectUriFor(origin, provider);
  const verifier = provider === "google" ? randomToken(48) : "";

  let authorizeUrl: string;
  if (provider === "google") {
    const credentials = googleCredentials();
    if (!credentials) return redirectTo("/login?error=unavailable", 302);
    authorizeUrl = await googleAuthorizeUrl({ clientId: credentials.clientId, redirectUri, state, codeVerifier: verifier });
  } else {
    const credentials = facebookCredentials();
    if (!credentials) return redirectTo("/login?error=unavailable", 302);
    authorizeUrl = facebookAuthorizeUrl({ appId: credentials.appId, redirectUri, state });
  }

  const stateCookie = serializeCookie(stateCookieName(provider), `${state}.${verifier}`, {
    maxAge: OAUTH_STATE_TTL_SECONDS,
    path: OAUTH_COOKIE_PATH,
    secure: origin.startsWith("https://"),
  });
  return redirectTo(authorizeUrl, 302, [stateCookie]);
}

async function resolveProfile(
  request: Request,
  provider: AuthProvider,
  origin: string,
  url: URL,
): Promise<ProviderProfile> {
  if (provider === "telegram") {
    const credentials = telegramCredentials();
    if (!credentials) throw new AuthFlowError("Telegram is not configured");
    return verifyTelegramLogin(url.searchParams, credentials.botToken, Math.floor(Date.now() / 1000));
  }

  const [expectedState = "", verifier = ""] = (readCookie(request, stateCookieName(provider)) ?? "").split(".");
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  const verifierMissing = provider === "google" && !verifier;
  if (!expectedState || verifierMissing || !state || !code || !safeEqual(state, expectedState)) {
    throw new AuthFlowError("OAuth state mismatch");
  }

  const redirectUri = redirectUriFor(origin, provider);
  if (provider === "google") {
    const credentials = googleCredentials();
    if (!credentials) throw new AuthFlowError("Google is not configured");
    return googleProfile({ ...credentials, redirectUri, code, codeVerifier: verifier });
  }
  const credentials = facebookCredentials();
  if (!credentials) throw new AuthFlowError("Facebook is not configured");
  return facebookProfile({ appId: credentials.appId, appSecret: credentials.appSecret, redirectUri, code });
}

export async function finishLogin(request: Request, provider: AuthProvider): Promise<Response> {
  const origin = appOrigin(request.headers);
  const secure = origin?.startsWith("https://") ?? false;
  const clearState = serializeCookie(stateCookieName(provider), "", { maxAge: 0, path: OAUTH_COOKIE_PATH, secure });
  const fail = (reason: string) => redirectTo(`/login?error=${reason}`, 302, [clearState]);

  const secret = getAuthSecret();
  if (!origin || !secret || !isProviderEnabled(provider) || !env.DB) return fail("unavailable");

  const url = new URL(request.url);
  if (url.searchParams.has("error")) return fail("cancelled");

  try {
    const profile = await resolveProfile(request, provider, origin, url);
    const userId = await resolveAccountUser(env.DB, profile);
    const token = await createSessionToken(secret, userId);
    return redirectTo("/account", 303, [clearState, sessionCookie(token, secure)]);
  } catch (error) {
    // Log only the provider and error class; never the query string, codes or tokens.
    console.error(`auth ${provider} callback failed: ${error instanceof Error ? error.name : "unknown"}`);
    return fail("failed");
  }
}

export function signOut(request: Request): Response {
  const origin = appOrigin(request.headers);
  const requestOrigin = request.headers.get("origin");
  const crossSite = request.headers.get("sec-fetch-site") === "cross-site";
  if (!origin || crossSite || (requestOrigin !== null && requestOrigin !== origin)) {
    return new Response("Forbidden", { status: 403 });
  }
  const cleared = serializeCookie(SESSION_COOKIE, "", { maxAge: 0, path: "/", secure: origin.startsWith("https://") });
  return redirectTo("/login", 303, [cleared]);
}
