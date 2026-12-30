/** Google / Telegram hisoblarini foydalanuvchiga bog'lash. */
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import type { ProviderProfile } from "@/server/auth/providers";
import type { LinkedAccount } from "@/shared/contract";
import { ensureUser } from "./social";

const { authAccounts, users } = schema;

function newUserId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `reader_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Bu Google/Telegram hisobi avval ro'yxatdan o'tganmi. */
export async function isProviderRegistered(db: Database, profile: Pick<ProviderProfile, "provider" | "subject">): Promise<boolean> {
  const row = await db.query.authAccounts.findFirst({
    where: and(eq(authAccounts.provider, profile.provider), eq(authAccounts.subject, profile.subject)),
    columns: { id: true },
  });
  return Boolean(row);
}

/**
 * Kirgan hisobning foydalanuvchisini qaytaradi. «Kirish» yorlig'idan kelgan notanish hisob bu yergacha
 * yetmaydi — uni `isProviderRegistered` oldinroq to'xtatadi (server/auth/login-flow.ts).
 *
 * Hisob birinchi marta kirayotgan bo'lsa, hozirgi mehmon akkauntga bog'lanadi —
 * shunda postlar, progress va rollar yo'qolmaydi. Faqat hozirgi akkauntda shu
 * provayderning boshqa hisobi bo'lsa (masalan, ikkinchi Google), yangi akkaunt ochiladi.
 */
export async function signInWithProvider(
  db: Database,
  currentUserId: string,
  profile: ProviderProfile,
): Promise<string> {
  const name = profile.name.trim().slice(0, 40) || "Kitobxon";
  const existing = await db.query.authAccounts.findFirst({
    where: and(eq(authAccounts.provider, profile.provider), eq(authAccounts.subject, profile.subject)),
  });
  if (existing) {
    await db
      .update(authAccounts)
      .set({ displayName: name, email: profile.email })
      .where(eq(authAccounts.id, existing.id));
    // Rasm hali qo'yilmagan bo'lsa — Google/Telegram rasmi (o'zi yuklagan rasm o'zgarmaydi).
    if (profile.avatarUrl) {
      await db.update(users).set({ avatarUrl: profile.avatarUrl }).where(and(eq(users.id, existing.userId), isNull(users.avatarUrl)));
    }
    return existing.userId;
  }

  const sameProvider = await db.query.authAccounts.findFirst({
    where: and(eq(authAccounts.userId, currentUserId), eq(authAccounts.provider, profile.provider)),
  });
  // Mehmon (hech qanday hisobga kirmagan) bo'lsa va bu email boshqa hisobda bo'lsa — o'sha hisobga ulanamiz,
  // shunda bir kishi uchun takroriy hisob ochilmaydi.
  let userId = sameProvider ? newUserId() : currentUserId;
  const email = profile.email?.trim().toLowerCase();
  if (email && !(await isSignedIn(db, currentUserId))) {
    const match = await db.query.authAccounts.findFirst({
      where: sql`lower(trim(${authAccounts.email})) = ${email}`,
      columns: { userId: true },
    });
    if (match) {
      const clash = await db.query.authAccounts.findFirst({
        where: and(eq(authAccounts.userId, match.userId), eq(authAccounts.provider, profile.provider)),
        columns: { id: true },
      });
      if (!clash) userId = match.userId;
    }
  }
  await ensureUser(db, userId);
  await db.insert(authAccounts).values({
    provider: profile.provider,
    subject: profile.subject,
    userId,
    email: profile.email,
    displayName: name,
  });

  // Mehmon hali ismini o'zgartirmagan bo'lsa, hisobdagi ism va rasmni olamiz.
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  const patch: { name?: string; avatarUrl?: string } = {};
  if (user && user.name === "Kitobxon") patch.name = name;
  if (user && !user.avatarUrl && profile.avatarUrl) patch.avatarUrl = profile.avatarUrl;
  if (Object.keys(patch).length) await db.update(users).set(patch).where(eq(users.id, userId));
  return userId;
}

export async function listAccounts(db: Database, userId: string): Promise<LinkedAccount[]> {
  const rows = await db.query.authAccounts.findMany({
    where: eq(authAccounts.userId, userId),
    columns: { provider: true, email: true, displayName: true },
  });
  return rows.map((r) => ({ provider: r.provider, label: r.email ?? r.displayName }));
}

/**
 * Tizimga kirganmi: Google/Telegram bog'langan yoki admin/moderator roli berilgan.
 * Kod bilan ulangan qurilma ham shu akkauntning o'zi, shuning uchun alohida tekshiruv kerak emas.
 */
export async function isSignedIn(db: Database, userId: string): Promise<boolean> {
  const [account, user] = await Promise.all([
    db.query.authAccounts.findFirst({ where: eq(authAccounts.userId, userId), columns: { id: true } }),
    db.query.users.findFirst({ where: eq(users.id, userId), columns: { role: true, status: true } }),
  ]);
  if (user && user.status !== "active") return false;
  return Boolean(account) || (user?.role ?? "user") !== "user";
}
