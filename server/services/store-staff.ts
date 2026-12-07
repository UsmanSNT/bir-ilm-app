/**
 * Book Store xodimlari va rollari. Bir Ilm rollaridan (users.role) mustaqil: do'kon admini bo'lish uchun
 * Bir Ilm admini bo'lish shart emas va aksincha.
 *
 * Yagona istisno — boshlang'ich sozlash: do'konda hali birorta ham egasi yo'q bo'lsa, Bir Ilm admini
 * birinchi kirganda do'kon egasi sifatida yoziladi (bir marta). Shundan keyin rollar faqat shu yerda.
 */
import { and, asc, eq, like, ne, or, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import { getUserRole, requireRole } from "./roles";
import {
  type BookKind,
  STORE_CAPABILITIES,
  storeCan,
  type StaffInput,
  type StoreCapability,
  type StoreMe,
  type StoreRole,
  type StoreStaffCandidate,
  type StoreStaffMember,
} from "@/shared/contract";

const { books, storeStaff, users } = schema;

const CAPABILITY_MESSAGES: Record<StoreCapability, string> = {
  orders: "Buyurtmalarni faqat do‘kon xodimlari ko‘radi.",
  chat: "Do‘kon yozishmalari faqat do‘kon xodimlari uchun.",
  books: "Do‘kon kitoblarini faqat do‘kon egasi yoki menejeri boshqaradi.",
  settings: "Do‘kon sozlamalarini faqat do‘kon egasi yoki menejeri o‘zgartiradi.",
  staff: "Xodimlarni faqat do‘kon egasi boshqaradi.",
};

/** Foydalanuvchining do'kondagi roli; null — oddiy xaridor. */
export async function storeRoleOf(db: Database, userId: string): Promise<StoreRole | null> {
  const row = await db.query.storeStaff.findFirst({ where: eq(storeStaff.userId, userId), columns: { role: true } });
  if (row) return row.role;
  const owner = await db.query.storeStaff.findFirst({ where: eq(storeStaff.role, "owner"), columns: { userId: true } });
  if (owner || (await getUserRole(db, userId)) !== "admin") return null;
  // Boshlang'ich sozlash: egasi yo'q do'konni Bir Ilm admini bir marta egallaydi.
  await db.insert(storeStaff).values({ userId, role: "owner", addedBy: userId }).onConflictDoNothing();
  return "owner";
}

export async function requireStore(db: Database, userId: string, capability: StoreCapability): Promise<StoreRole> {
  const role = await storeRoleOf(db, userId);
  if (!storeCan(role, capability)) throw forbidden(CAPABILITY_MESSAGES[capability]);
  return role!;
}

export async function getStoreMe(db: Database, userId: string): Promise<StoreMe> {
  const role = await storeRoleOf(db, userId);
  const can = Object.fromEntries(Object.keys(STORE_CAPABILITIES).map((key) => [key, storeCan(role, key as StoreCapability)])) as StoreMe["can"];
  return { role, can };
}

/** Do'kon xodimlarining id lari (bildirishnoma va realtime uchun). */
export async function staffIds(db: Database, capability: StoreCapability = "chat"): Promise<string[]> {
  const rows = await db.select({ userId: storeStaff.userId, role: storeStaff.role }).from(storeStaff);
  return rows.filter((row) => storeCan(row.role, capability)).map((row) => row.userId);
}

export async function listStaff(db: Database): Promise<StoreStaffMember[]> {
  return db
    .select({ userId: storeStaff.userId, name: users.name, username: users.username, role: storeStaff.role, createdAt: storeStaff.createdAt })
    .from(storeStaff)
    .innerJoin(users, eq(users.id, storeStaff.userId))
    .orderBy(asc(storeStaff.createdAt));
}

/** Xodim qo'shish uchun qidiruv: ism, tahallus yoki id bo'yicha (faqat ro'yxatdan o'tganlar). */
export async function findStaffCandidates(db: Database, query: string): Promise<StoreStaffCandidate[]> {
  const q = query.trim().replace(/^@/, "");
  if (q.length < 2) return [];
  const pattern = `%${q}%`;
  const rows = await db
    .select({ userId: users.id, name: users.name, username: users.username, role: storeStaff.role })
    .from(users)
    .leftJoin(storeStaff, eq(storeStaff.userId, users.id))
    .where(and(
      or(like(users.name, pattern), like(users.username, pattern), eq(users.id, q)),
      sql`exists (select 1 from auth_accounts a where a.user_id = ${users.id})`,
    ))
    .limit(10);
  return rows.map((row) => ({ ...row, role: row.role ?? null }));
}

/** Rol berish yoki o'zgartirish. Oxirgi egani pasaytirib bo'lmaydi — do'kon egasiz qolmasin. */
export async function setStaff(db: Database, actorId: string, input: StaffInput): Promise<StoreStaffMember[]> {
  const user = await db.query.users.findFirst({ where: eq(users.id, input.userId), columns: { id: true } });
  if (!user) throw notFound("Foydalanuvchi topilmadi.");
  const current = await db.query.storeStaff.findFirst({ where: eq(storeStaff.userId, input.userId), columns: { role: true } });
  if (current?.role === "owner" && input.role !== "owner") await assertAnotherOwner(db, input.userId);
  await db
    .insert(storeStaff)
    .values({ userId: input.userId, role: input.role, addedBy: actorId })
    .onConflictDoUpdate({ target: storeStaff.userId, set: { role: input.role } });
  return listStaff(db);
}

export async function removeStaff(db: Database, userId: string): Promise<StoreStaffMember[]> {
  const current = await db.query.storeStaff.findFirst({ where: eq(storeStaff.userId, userId), columns: { role: true } });
  if (!current) throw notFound("Xodim topilmadi.");
  if (current.role === "owner") await assertAnotherOwner(db, userId);
  await db.delete(storeStaff).where(eq(storeStaff.userId, userId));
  return listStaff(db);
}

async function assertAnotherOwner(db: Database, userId: string) {
  const other = await db.query.storeStaff.findFirst({ where: and(eq(storeStaff.role, "owner"), ne(storeStaff.userId, userId)), columns: { userId: true } });
  if (!other) throw badRequest("Do‘konda kamida bitta ega qolishi kerak.");
}

// ── Kitob tahrirlash huquqi ─────────────────────────────────────────
// Kutubxona kitoblari — Bir Ilm admin/moderatori; do'kon kitoblari — do'kon egasi/menejeri.

export async function canEditBookKind(db: Database, userId: string, kind: BookKind): Promise<boolean> {
  if (kind === "store") return storeCan(await storeRoleOf(db, userId), "books");
  const role = await getUserRole(db, userId);
  return role === "admin" || role === "moderator";
}

export async function requireBookEditor(db: Database, userId: string, kind: BookKind, action = "tahrirlaydi"): Promise<void> {
  if (kind === "store") {
    await requireStore(db, userId, "books");
    return;
  }
  await requireRole(db, userId, ["admin", "moderator"], `Kitobni faqat admin yoki moderator ${action}.`);
}

/** Mavjud kitob uchun: avval turini aniqlaydi (yo'q bo'lsa — 404). */
export async function requireBookEditorFor(db: Database, userId: string, bookId: string, action = "tahrirlaydi"): Promise<void> {
  const row = await db.query.books.findFirst({ where: eq(books.id, bookId), columns: { kind: true } });
  if (!row) throw notFound("Kitob topilmadi.");
  await requireBookEditor(db, userId, row.kind, action);
}
