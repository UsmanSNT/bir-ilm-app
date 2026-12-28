/**
 * Kitob bozori: do'kon xodimlari va rollari — har do'konda alohida (`shop_members`). Bir Ilm rollaridan
 * (users.role) mustaqil: do'kon admini bo'lish uchun Bir Ilm admini bo'lish shart emas va aksincha.
 *
 * Yagona istisno — boshlang'ich sozlash: asosiy (`main`) do'konda hali birorta ham egasi yo'q bo'lsa, Bir Ilm admini
 * birinchi kirganda shu do'kon egasi sifatida yoziladi (bir marta). Shundan keyin rollar faqat shu yerda.
 *
 * Xodim API'lari do'konni so'rov manzilidagi `?shop=<id>` dan oladi (`shopFrom`); yo'q bo'lsa — asosiy do'kon.
 */
import { and, asc, eq, like, ne, or, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { badRequest, forbidden, notFound } from "@/server/http/errors";
import { getUserRole, requireRole } from "./roles";
import {
  type BookKind,
  MAIN_SHOP_ID,
  type MyShop,
  SHOP_ID_PATTERN,
  STORE_CAPABILITIES,
  storeCan,
  type StaffInput,
  type StoreCapability,
  type StoreMe,
  type StoreRole,
  type StoreStaffCandidate,
  type StoreStaffMember,
} from "@/shared/contract";

const { books, shopMembers, shops, users } = schema;

const CAPABILITY_MESSAGES: Record<StoreCapability, string> = {
  orders: "Buyurtmalarni faqat do‘kon xodimlari ko‘radi.",
  chat: "Do‘kon yozishmalari faqat do‘kon xodimlari uchun.",
  books: "Do‘kon kitoblarini faqat do‘kon egasi yoki menejeri boshqaradi.",
  settings: "Do‘kon sozlamalarini faqat do‘kon egasi yoki menejeri o‘zgartiradi.",
  staff: "Xodimlarni faqat do‘kon egasi boshqaradi.",
};

/** So'rov manzilidagi `?shop=` (xodim API'lari uchun). Noto'g'ri qiymat — asosiy do'kon emas, 404. */
export function shopFrom(request: Request): string {
  const raw = new URL(request.url).searchParams.get("shop");
  if (!raw) return MAIN_SHOP_ID;
  if (!SHOP_ID_PATTERN.test(raw)) throw notFound("Do‘kon topilmadi.");
  return raw;
}

/** Foydalanuvchining shu do'kondagi roli; null — oddiy xaridor. */
export async function storeRoleOf(db: Database, shopId: string, userId: string): Promise<StoreRole | null> {
  const [row] = await db
    .select({ role: shopMembers.role, status: shops.status })
    .from(shopMembers)
    .innerJoin(shops, eq(shops.id, shopMembers.shopId))
    .where(and(eq(shopMembers.shopId, shopId), eq(shopMembers.userId, userId)));
  if (row) return row.status === "deleted" ? null : row.role;
  if (shopId !== MAIN_SHOP_ID) return null;
  const owner = await db.query.shopMembers.findFirst({ where: and(eq(shopMembers.shopId, shopId), eq(shopMembers.role, "owner")), columns: { userId: true } });
  if (owner || (await getUserRole(db, userId)) !== "admin") return null;
  // Boshlang'ich sozlash: egasi yo'q asosiy do'konni Bir Ilm admini bir marta egallaydi.
  await ensureMainShop(db);
  await db.insert(shopMembers).values({ shopId, userId, role: "owner", addedBy: userId }).onConflictDoNothing();
  return "owner";
}

/** Asosiy do'kon qatori (migratsiya yozadi; bo'sh bazada — shu yerda). */
export async function ensureMainShop(db: Database): Promise<void> {
  await db
    .insert(shops)
    .values({ id: MAIN_SHOP_ID, slug: "bir-ilm", name: "Bir Ilm do‘koni", tagline: "Klub tanlagan kitoblar", status: "active" })
    .onConflictDoNothing();
}

/** Bloklangan do'kon xodimlari ham kira oladi (mavjud buyurtmalarni yakunlash uchun). Yo'q yoki o'chirilgan do'kon — 404. */
async function assertShop(db: Database, shopId: string): Promise<void> {
  if (shopId === MAIN_SHOP_ID) return ensureMainShop(db);
  const row = await db.query.shops.findFirst({ where: eq(shops.id, shopId), columns: { status: true } });
  if (!row || row.status === "deleted") throw notFound("Do‘kon topilmadi.");
}

export async function requireStore(db: Database, shopId: string, userId: string, capability: StoreCapability): Promise<StoreRole> {
  await assertShop(db, shopId);
  const role = await storeRoleOf(db, shopId, userId);
  if (!storeCan(role, capability)) throw forbidden(CAPABILITY_MESSAGES[capability]);
  return role!;
}

export async function myShops(db: Database, userId: string): Promise<MyShop[]> {
  return db
    .select({ id: shops.id, slug: shops.slug, name: shops.name, status: shops.status, role: shopMembers.role })
    .from(shopMembers)
    .innerJoin(shops, eq(shops.id, shopMembers.shopId))
    .where(and(eq(shopMembers.userId, userId), ne(shops.status, "deleted")))
    .orderBy(asc(shopMembers.createdAt));
}

/** `shopId` berilmasa — foydalanuvchining birinchi do'koni (yo'q bo'lsa asosiy). */
export async function getStoreMe(db: Database, userId: string, shopId: string | null = null): Promise<StoreMe> {
  // Asosiy do'kon uchun boshlang'ich sozlash shu yerda ham ishlaydi (Bir Ilm admini birinchi kirishi).
  if (!shopId || shopId === MAIN_SHOP_ID) await storeRoleOf(db, MAIN_SHOP_ID, userId);
  const shopsList = await myShops(db, userId);
  const target = shopId ?? shopsList[0]?.id ?? MAIN_SHOP_ID;
  const role = shopsList.find((s) => s.id === target)?.role ?? (await storeRoleOf(db, target, userId));
  const can = Object.fromEntries(Object.keys(STORE_CAPABILITIES).map((key) => [key, storeCan(role, key as StoreCapability)])) as StoreMe["can"];
  return { shopId: target, role, can, shops: shopsList };
}

/** Do'kon xodimlarining id lari (bildirishnoma va realtime uchun). */
export async function staffIds(db: Database, shopId: string, capability: StoreCapability): Promise<string[]> {
  // Bloklangan xodimga xaridorlar ma'lumoti (buyurtma xabari) ketmasin.
  const rows = await db
    .select({ userId: shopMembers.userId, role: shopMembers.role })
    .from(shopMembers)
    .innerJoin(users, eq(users.id, shopMembers.userId))
    .where(and(eq(shopMembers.shopId, shopId), eq(users.status, "active")));
  return rows.filter((row) => storeCan(row.role, capability)).map((row) => row.userId);
}

export async function listStaff(db: Database, shopId: string): Promise<StoreStaffMember[]> {
  return db
    .select({ userId: shopMembers.userId, name: users.name, username: users.username, role: shopMembers.role, createdAt: shopMembers.createdAt })
    .from(shopMembers)
    .innerJoin(users, eq(users.id, shopMembers.userId))
    .where(eq(shopMembers.shopId, shopId))
    .orderBy(asc(shopMembers.createdAt));
}

/** Xodim qo'shish uchun qidiruv: ism, tahallus yoki id bo'yicha (faqat ro'yxatdan o'tganlar). */
export async function findStaffCandidates(db: Database, shopId: string, query: string): Promise<StoreStaffCandidate[]> {
  const q = query.trim().replace(/^@/, "");
  if (q.length < 2) return [];
  const pattern = `%${q}%`;
  const rows = await db
    .select({ userId: users.id, name: users.name, username: users.username, role: shopMembers.role })
    .from(users)
    .leftJoin(shopMembers, and(eq(shopMembers.userId, users.id), eq(shopMembers.shopId, shopId)))
    .where(and(
      or(like(users.name, pattern), like(users.username, pattern), eq(users.id, q)),
      eq(users.status, "active"),
      sql`exists (select 1 from auth_accounts a where a.user_id = ${users.id})`,
    ))
    .limit(10);
  return rows.map((row) => ({ ...row, role: row.role ?? null }));
}

const memberOf = (shopId: string, userId: string) => and(eq(shopMembers.shopId, shopId), eq(shopMembers.userId, userId));

/** Rol berish yoki o'zgartirish. Oxirgi egani pasaytirib bo'lmaydi — do'kon egasiz qolmasin. */
export async function setStaff(db: Database, shopId: string, actorId: string, input: StaffInput): Promise<StoreStaffMember[]> {
  const user = await db.query.users.findFirst({ where: eq(users.id, input.userId), columns: { id: true } });
  if (!user) throw notFound("Foydalanuvchi topilmadi.");
  const current = await db.query.shopMembers.findFirst({ where: memberOf(shopId, input.userId), columns: { role: true } });
  if (current?.role === "owner" && input.role !== "owner") await assertAnotherOwner(db, shopId, input.userId);
  await db
    .insert(shopMembers)
    .values({ shopId, userId: input.userId, role: input.role, addedBy: actorId })
    .onConflictDoUpdate({ target: [shopMembers.shopId, shopMembers.userId], set: { role: input.role } });
  return listStaff(db, shopId);
}

export async function removeStaff(db: Database, shopId: string, userId: string): Promise<StoreStaffMember[]> {
  const current = await db.query.shopMembers.findFirst({ where: memberOf(shopId, userId), columns: { role: true } });
  if (!current) throw notFound("Xodim topilmadi.");
  if (current.role === "owner") await assertAnotherOwner(db, shopId, userId);
  await db.delete(shopMembers).where(memberOf(shopId, userId));
  return listStaff(db, shopId);
}

async function assertAnotherOwner(db: Database, shopId: string, userId: string) {
  const other = await db.query.shopMembers.findFirst({
    where: and(eq(shopMembers.shopId, shopId), eq(shopMembers.role, "owner"), ne(shopMembers.userId, userId)),
    columns: { userId: true },
  });
  if (!other) throw badRequest("Do‘konda kamida bitta ega qolishi kerak.");
}

// ── Kitob tahrirlash huquqi ─────────────────────────────────────────
// Kutubxona kitoblari — Bir Ilm admin/moderatori; do'kon kitoblari — o'sha do'konning egasi/menejeri.

export async function canEditBookKind(db: Database, userId: string, kind: BookKind, shopId: string = MAIN_SHOP_ID): Promise<boolean> {
  if (kind === "store") return storeCan(await storeRoleOf(db, shopId, userId), "books");
  const role = await getUserRole(db, userId);
  return role === "admin" || role === "moderator";
}

export async function requireBookEditor(db: Database, userId: string, kind: BookKind, action = "tahrirlaydi", shopId: string = MAIN_SHOP_ID): Promise<void> {
  if (kind === "store") {
    await requireStore(db, shopId, userId, "books");
    return;
  }
  await requireRole(db, userId, ["admin", "moderator"], `Kitobni faqat admin yoki moderator ${action}.`);
}

/** Mavjud kitob uchun: avval turini va do'konini aniqlaydi (yo'q bo'lsa — 404). */
export async function requireBookEditorFor(db: Database, userId: string, bookId: string, action = "tahrirlaydi"): Promise<void> {
  const row = await db.query.books.findFirst({ where: eq(books.id, bookId), columns: { kind: true, shopId: true } });
  if (!row) throw notFound("Kitob topilmadi.");
  await requireBookEditor(db, userId, row.kind, action, row.shopId ?? MAIN_SHOP_ID);
}
