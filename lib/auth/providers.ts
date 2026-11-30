import { base64UrlEncode, hmacKeyFromRaw, safeEqual, sha256, toHex } from "./crypto";
import type { AuthProvider } from "./config";

export type ProviderProfile = {
  provider: AuthProvider;
  providerUserId: string;
  name: string;
  email: string | null;
  /** True only when the provider itself asserts the email is verified. */
  emailVerified: boolean;
};

export class AuthFlowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthFlowError";
  }
}

const FETCH_TIMEOUT_MS = 8000;
const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const FACEBOOK_GRAPH_VERSION = "v23.0";
const FACEBOOK_DIALOG_URL = `https://www.facebook.com/${FACEBOOK_GRAPH_VERSION}/dialog/oauth`;
const FACEBOOK_GRAPH_URL = `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}`;
const TELEGRAM_MAX_AUTH_AGE_SECONDS = 86400;

async function requestJson(url: string, init: RequestInit = {}): Promise<unknown> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new AuthFlowError(`Provider responded with HTTP ${response.status}`);
  return response.json();
}

function requiredString(source: unknown, key: string): string {
  const value = typeof source === "object" && source !== null ? (source as Record<string, unknown>)[key] : undefined;
  if (typeof value !== "string" || value.length === 0) throw new AuthFlowError(`Missing field: ${key}`);
  return value;
}

function optionalString(source: unknown, key: string): string | null {
  const value = typeof source === "object" && source !== null ? (source as Record<string, unknown>)[key] : undefined;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeEmail(value: string | null): string | null {
  return value ? value.toLowerCase() : null;
}

// ---- Google (OpenID Connect, authorization code + PKCE) ----

export async function googleAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeVerifier: string;
}): Promise<string> {
  const challenge = base64UrlEncode(await sha256(new TextEncoder().encode(input.codeVerifier)));
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: input.state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${GOOGLE_AUTHORIZE_URL}?${params}`;
}

export async function googleProfile(input: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  code: string;
  codeVerifier: string;
}): Promise<ProviderProfile> {
  const token = await requestJson(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: "authorization_code",
      code_verifier: input.codeVerifier,
    }),
  });
  const accessToken = requiredString(token, "access_token");
  const info = await requestJson(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return {
    provider: "google",
    providerUserId: requiredString(info, "sub"),
    name: optionalString(info, "name") ?? "",
    email: normalizeEmail(optionalString(info, "email")),
    emailVerified: (info as { email_verified?: unknown }).email_verified === true,
  };
}

// ---- Facebook (OAuth 2.0 authorization code) ----

export function facebookAuthorizeUrl(input: { appId: string; redirectUri: string; state: string }): string {
  const params = new URLSearchParams({
    client_id: input.appId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: "email,public_profile",
    state: input.state,
  });
  return `${FACEBOOK_DIALOG_URL}?${params}`;
}

export async function facebookProfile(input: {
  appId: string;
  appSecret: string;
  redirectUri: string;
  code: string;
}): Promise<ProviderProfile> {
  const tokenUrl = `${FACEBOOK_GRAPH_URL}/oauth/access_token?${new URLSearchParams({
    client_id: input.appId,
    client_secret: input.appSecret,
    redirect_uri: input.redirectUri,
    code: input.code,
  })}`;
  const token = await requestJson(tokenUrl);
  const accessToken = requiredString(token, "access_token");
  const me = await requestJson(`${FACEBOOK_GRAPH_URL}/me?fields=id,name,email`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  // Facebook's email is not treated as verified, so it never links to an existing account.
  return {
    provider: "facebook",
    providerUserId: requiredString(me, "id"),
    name: optionalString(me, "name") ?? "",
    email: normalizeEmail(optionalString(me, "email")),
    emailVerified: false,
  };
}

// ---- Telegram Login Widget (signed query parameters) ----

/**
 * Verifies https://core.telegram.org/widgets/login#checking-authorization.
 * secret_key = SHA256(bot_token); hash = hex(HMAC_SHA256(secret_key, data_check_string)).
 */
export async function verifyTelegramLogin(
  params: URLSearchParams,
  botToken: string,
  nowSeconds: number,
): Promise<ProviderProfile> {
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) throw new AuthFlowError("Invalid Telegram hash");

  const fields: string[] = [];
  for (const [key, value] of params) {
    if (key !== "hash") fields.push(`${key}=${value}`);
  }
  fields.sort();
  const dataCheckString = fields.join("\n");

  const secretKey = await sha256(new TextEncoder().encode(botToken));
  const key = await hmacKeyFromRaw(secretKey, "sign");
  const expected = toHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(dataCheckString))));
  if (!safeEqual(expected, hash)) throw new AuthFlowError("Telegram signature mismatch");

  const authDate = Number(params.get("auth_date"));
  if (!Number.isInteger(authDate) || nowSeconds - authDate > TELEGRAM_MAX_AUTH_AGE_SECONDS || authDate - nowSeconds > 60) {
    throw new AuthFlowError("Telegram login data is stale");
  }

  const id = params.get("id");
  if (!id || !/^\d+$/.test(id)) throw new AuthFlowError("Invalid Telegram user id");
  const name = [params.get("first_name"), params.get("last_name")].filter(Boolean).join(" ").trim();
  return {
    provider: "telegram",
    providerUserId: id,
    name: name || params.get("username") || "",
    email: null,
    emailVerified: false,
  };
}

