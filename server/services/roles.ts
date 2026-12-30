/** Global rollar: kim admin, kim moderator. HTTP va WebSocket ikkalasi ham shu yerdan so'raydi. */
import { and, desc, eq, inArray, like, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import { isSelfDeleted } from "./user-status";
import type { AdminUser, AdminUserKind, AdminUsersSummary, SetUserStatusInput, UserRole } from "@/shared/contract";

const { authAccounts, loginChallenges, loginCodes, passwordResets, userSessions, users } = schema;

export async function getUserRole(db: Database, userId: string): Promise<UserRole> {
  const row = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { role: true, status: true },
  });
  return row?.status === "active" ? row.role : "user";
}

export async function requireRole(
  db: Database,
  userId: string,
  allowed: readonly UserRole[],
  message = "Bu amal faqat admin uchun.",
): Promise<UserRole> {
  const role = await getUserRole(db, userId);
  if (!allowed.includes(role)) throw forbidden(message);
  return role;
}

/** Ro'yxatdan o'tgan: email/Google/Telegram hisobi bor yoki admin/moderator roli berilgan. */
const registeredSql = sql`(exists (select 1 from auth_accounts a where a.user_id = ${users.id}) or ${users.role} != 'user')`;

const activeSql = sql`${users.status} = 'active'`;
const KIND_FILTERS: Record<AdminUserKind, SQL | undefined> = {
  all: undefined,
  registered: registeredSql,
  guests: sql`(${activeSql} and not ${registeredSql})`,
  active: sql`(${activeSql} and ${registeredSql})`,
  blocked: eq(users.status, "blocked"),
  deleted: eq(users.status, "deleted"),
};

const userColumns = {
  id: users.id,
  name: users.name,
  role: users.role,
  createdAt: users.createdAt,
  status: users.status,
  statusReason: users.statusReason,
  statusAt: users.statusAt,
  // Jadval nomi to'g'ridan-to'g'ri: drizzle korrelyatsion subquery'da ustunni jadvalsiz yozadi.
  lastVisitAt: sql<string | null>`(select max(v.last_at) from site_visits v where v.user_id = users.id)`,
};
type UserRow = Omit<AdminUser, "accounts" | "registered">;

async function withAccounts(db: Database, rows: UserRow[]): Promise<AdminUser[]> {
  const accounts = rows.length
    ? await db
        .select({ userId: authAccounts.userId, provider: authAccounts.provider, email: authAccounts.email, displayName: authAccounts.displayName })
        .from(authAccounts)
        .where(inArray(authAccounts.userId, rows.map((r) => r.id)))
    : [];
  return rows.map((row) => {
    const linked = accounts
      .filter((a) => a.userId === row.id)
      .map((a) => ({ provider: a.provider, label: a.email ?? a.displayName }));
    return { ...row, accounts: linked, registered: linked.length > 0 || row.role !== "user" };
  });
}

export async function listUsers(db: Database, q?: string, kind: AdminUserKind = "all"): Promise<AdminUser[]> {
  const pattern = q ? `%${q}%` : null;
  const conditions = [
    pattern
      ? or(
          like(users.name, pattern),
          like(users.id, pattern),
          sql`exists (select 1 from auth_accounts a where a.user_id = ${users.id} and (a.email like ${pattern} or a.display_name like ${pattern}))`,
        )
      : undefined,
    KIND_FILTERS[kind],
  ];
  const rows = await db
    .select(userColumns)
    .from(users)
    .where(and(...conditions))
    .orderBy(desc(sql`coalesce(${users.statusAt}, ${users.createdAt})`))
    .limit(100);
  return withAccounts(db, rows);
}

/** Lokal bazada bir xil nomli ustunlar aralashmasin — har biriga nom beriladi. */
const countIf = (name: keyof AdminUsersSummary, condition: SQL) => sql<number>`coalesce(sum(case when ${condition} then 1 else 0 end), 0)`.as(name);

/** Panel tepasidagi sonlar: ro'yxat 100 tagacha kesilgani uchun alohida hisoblanadi. */
export async function usersSummary(db: Database): Promise<AdminUsersSummary> {
  const [row] = await db
    .select({
      registered: countIf("registered", registeredSql),
      guests: countIf("guests", KIND_FILTERS.guests!),
      moderators: countIf("moderators", eq(users.role, "moderator")),
      admins: countIf("admins", eq(users.role, "admin")),
      active: countIf("active", KIND_FILTERS.active!),
      blocked: countIf("blocked", KIND_FILTERS.blocked!),
      deleted: countIf("deleted", KIND_FILTERS.deleted!),
    })
    .from(users);
  return {
    registered: Number(row.registered),
    guests: Number(row.guests),
    moderators: Number(row.moderators),
    admins: Number(row.admins),
    active: Number(row.active),
    blocked: Number(row.blocked),
    deleted: Number(row.deleted),
  };
}

export async function setUserRole(
  db: Database,
  actorId: string,
  targetId: string,
  role: UserRole,
): Promise<AdminUser> {
  await requireRole(db, actorId, ["admin"], "Rollarni faqat admin o'zgartira oladi.");
  // Admin o'zini tushirib yuborsa, tizimda admin qolmasligi mumkin.
  if (actorId === targetId) throw badRequest("O'z rolingizni o'zgartira olmaysiz.");

  const [target] = await db
    .select(userColumns)
    .from(users)
    .where(eq(users.id, targetId));
  if (!target) throw notFound("Foydalanuvchi topilmadi.");
  if (target.status !== "active") throw badRequest("Avval hisobni faollashtiring, keyin rol bering.");
  // Rol faqat ro'yxatdan o'tganga beriladi: mehmonni keyin tanib bo'lmaydi va u hisobni yo'qotishi mumkin.
  const [registered] = await withAccounts(db, [target]);
  if (!registered.registered) {
    throw badRequest("Rol faqat ro'yxatdan o'tgan (email, Google yoki Telegram) foydalanuvchiga beriladi. Bu mehmon hali kirmagan.");
  }

  await db.update(users).set({ role }).where(eq(users.id, targetId));
  return { ...registered, role, registered: registered.accounts.length > 0 || role !== "user" };
}

/**
 * Bloklash, o'chirish (yumshoq — ma'lumot bazada qoladi) va qayta faollashtirish. Bloklash va o'chirishda barcha
 * sessiyalar va kirish kodlari shu zahoti bekor bo'ladi.
 */
export async function setUserStatus(db: Database, actorId: string, targetId: string, input: SetUserStatusInput): Promise<AdminUser> {
  await requireRole(db, actorId, ["admin"], "Foydalanuvchi holatini faqat admin o'zgartiradi.");
  if (actorId === targetId) throw badRequest("O'z hisobingizni bloklab yoki o'chirib bo'lmaydi.");
  const load = async () => {
    const [row] = await db.select(userColumns).from(users).where(eq(users.id, targetId));
    return row ? (await withAccounts(db, [row]))[0] : null;
  };
  const target = await load();
  if (!target) throw notFound("Foydalanuvchi topilmadi.");
  if (input.status !== "active" && target.role === "admin") throw badRequest("Adminni bloklash yoki o'chirish uchun avval admin rolini oling.");
  if (input.status === "blocked" && !target.registered) {
    throw badRequest("Mehmonni bloklab bo'lmaydi: u cookie'ni tozalab qayta kiradi. Kerak bo'lsa, o'chiring.");
  }
  // Hisobini o'zi o'chirgan: ma'lumotlari yo'q qilingan, tiklaydigan narsa qolmagan.
  if (await isSelfDeleted(db, targetId)) throw badRequest("Bu hisobni egasi o'zi o'chirgan — ma'lumotlari yo'q qilingan, tiklab bo'lmaydi.");
  const stamp = new Date().toISOString();
  const update = db
    .update(users)
    .set({ status: input.status, statusReason: input.status === "active" ? "" : input.reason, statusAt: stamp, statusBy: actorId })
    .where(eq(users.id, targetId));
  if (input.status === "active") await update;
  else {
    await db.batch([
      update,
      db.delete(userSessions).where(eq(userSessions.userId, targetId)),
      db.delete(loginCodes).where(eq(loginCodes.userId, targetId)),
      db.delete(loginChallenges).where(eq(loginChallenges.userId, targetId)),
      db.delete(passwordResets).where(eq(passwordResets.userId, targetId)),
    ]);
  }
  const updated = await load();
  if (!updated) throw notFound("Foydalanuvchi topilmadi.");
  return updated;
}
