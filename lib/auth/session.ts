import { base64UrlDecode, base64UrlEncode, hmacSign, hmacVerify } from "./crypto";
import { serializeCookie } from "./cookies";

export const SESSION_COOKIE = "bir_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

type SessionPayload = { uid: string; exp: number };

export function sessionCookie(token: string, secure: boolean): string {
  return serializeCookie(SESSION_COOKIE, token, { maxAge: SESSION_MAX_AGE_SECONDS, path: "/", secure });
}

export async function createSessionToken(secret: string, userId: string, nowMs: number = Date.now()): Promise<string> {
  const payload: SessionPayload = { uid: userId, exp: Math.floor(nowMs / 1000) + SESSION_MAX_AGE_SECONDS };
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  return `${encoded}.${await hmacSign(secret, encoded)}`;
}

export async function readSessionUserId(secret: string, token: string | null | undefined, nowMs: number = Date.now()): Promise<string | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!(await hmacVerify(secret, encoded, signature))) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded)));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { uid, exp } = parsed as Partial<SessionPayload>;
  if (typeof uid !== "string" || typeof exp !== "number") return null;
  if (exp * 1000 <= nowMs) return null;
  return uid;
}
