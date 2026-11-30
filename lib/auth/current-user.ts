import { cookies } from "next/headers";
import { env } from "cloudflare:workers";
import { getAuthSecret } from "./config";
import { readSessionUserId, SESSION_COOKIE } from "./session";

export type AccountUser = { id: string; name: string; email: string | null };

/** Session user id from the signed cookie. Does not touch the database. */
export async function getSessionUserId(): Promise<string | null> {
  const secret = getAuthSecret();
  if (!secret) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return readSessionUserId(secret, token);
}

/** Signed-in user record, or null when there is no valid session or the user was removed. */
export async function getSessionUser(): Promise<AccountUser | null> {
  const userId = await getSessionUserId();
  if (!userId || !env.DB) return null;
  return env.DB
    .prepare("SELECT id, name, email FROM users WHERE id = ?")
    .bind(userId)
    .first<AccountUser>();
}
