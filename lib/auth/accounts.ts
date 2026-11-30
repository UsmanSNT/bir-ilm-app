import { randomHex } from "./crypto";
import type { ProviderProfile } from "./providers";

const MAX_NAME_LENGTH = 60;
const DEFAULT_NAME = "Kitobxon";

function displayName(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, " ");
  return (cleaned || DEFAULT_NAME).slice(0, MAX_NAME_LENGTH);
}

/**
 * Maps a verified provider identity to an application user.
 * 1. Known (provider, provider_user_id) pair -> its user.
 * 2. Provider-verified email matching an existing user -> link the provider to that user.
 * 3. Otherwise create a new user.
 */
export async function resolveAccountUser(db: D1Database, profile: ProviderProfile): Promise<string> {
  const known = await db
    .prepare("SELECT user_id AS userId FROM auth_accounts WHERE provider = ? AND provider_user_id = ?")
    .bind(profile.provider, profile.providerUserId)
    .first<{ userId: string }>();
  if (known) return known.userId;

  let userId: string | null = null;
  if (profile.email && profile.emailVerified) {
    const match = await db
      .prepare("SELECT id FROM users WHERE lower(email) = ? ORDER BY created_at ASC LIMIT 1")
      .bind(profile.email)
      .first<{ id: string }>();
    userId = match?.id ?? null;
  }

  if (!userId) {
    userId = `acct_${randomHex(16)}`;
    await db
      .prepare("INSERT INTO users (id, name, email) VALUES (?, ?, ?)")
      // Only provider-verified emails become account-matching keys; unverified ones stay on auth_accounts.
      .bind(userId, displayName(profile.name), profile.emailVerified ? profile.email : null)
      .run();
  }

  // OR IGNORE handles two concurrent callbacks for the same identity; the winner's user is kept.
  await db
    .prepare("INSERT OR IGNORE INTO auth_accounts (provider, provider_user_id, user_id, email) VALUES (?, ?, ?, ?)")
    .bind(profile.provider, profile.providerUserId, userId, profile.email)
    .run();

  const stored = await db
    .prepare("SELECT user_id AS userId FROM auth_accounts WHERE provider = ? AND provider_user_id = ?")
    .bind(profile.provider, profile.providerUserId)
    .first<{ userId: string }>();
  if (!stored) throw new Error("auth_accounts row missing after insert");
  return stored.userId;
}
