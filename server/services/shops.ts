/**
 * Kitob bozori: do'konlar. Xaridor faol do'konlarni ko'radi; ro'yxatdan o'tgan foydalanuvchi do'kon ochish
 * arizasini yuboradi (egasi bo'ladi, holati «pending»); Bir Ilm admini arizani tasdiqlaydi yoki do'konni to'xtatadi.
 */
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, notFound } from "@/server/http/errors";
import { requireSignedIn } from "./community";
import { requireRole } from "./roles";
import { getPublicSettings } from "./store-settings";
import { ensureMainShop, requireStore } from "./store-staff";
import {
  MAIN_SHOP_ID,
  type AdminShop,
  type MyShop,
  type ShopCreateInput,
  type ShopDetail,
  type ShopPatchInput,
  type ShopStatus,
  type ShopSummary,
} from "@/shared/contract";

const { shopMembers, shops, users } = schema;

/** Bitta foydalanuvchi ochishi mumkin bo'lgan do'konlar (ariza bilan birga). */
const SHOPS_PER_OWNER = 3;

// Jadval nomi to'g'ridan-to'g'ri: drizzle korrelyatsion subquery'da ustunni jadvalsiz yozadi.
const booksSql = sql<number>`(select count(*) from books b where b.shop_id = shops.id and b.kind = 'store' and b.price > 0)`;
const ratingSql = sql<number>`coalesce((select avg(r.rating) from book_reviews r join books b on b.id = r.book_id where b.shop_id = shops.id), 0)`;

const summaryColumns = {
  id: shops.id,
  slug: shops.slug,
  name: shops.name,
  tagline: shops.tagline,
  color: shops.color,
  logoFile: shops.logoFile,
  updatedAt: shops.updatedAt,
  status: shops.status,
  books: booksSql,
  rating: ratingSql,
};

type SummaryRow = { id: string; slug: string; name: string; tagline: string; color: string; logoFile: string | null; updatedAt: string; status: ShopStatus; books: number; rating: number };

function toSummary({ logoFile, updatedAt, books, rating, ...row }: SummaryRow): ShopSummary {
  return {
    ...row,
    logoUrl: logoFile ? `/media/shops/${row.id}/${logoFile}?v=${encodeURIComponent(updatedAt)}` : null,
    books: Number(books),
    rating: Math.round(Number(rating) * 10) / 10,
  };
}

/** Xaridorga: faol do'konlar — asosiy do'kon birinchi, keyin kitobi ko'plari. */
export async function listShops(db: Database): Promise<ShopSummary[]> {
  await ensureMainShop(db);
  const rows = await db
    .select(summaryColumns)
    .from(shops)
    .where(eq(shops.status, "active"))
    .orderBy(sql`${shops.id} = ${MAIN_SHOP_ID} desc`, sql`${booksSql} desc`, asc(shops.name));
  return rows.map(toSummary);
}

/** Bir Ilm admini: barcha holatdagi do'konlar egasi bilan; oxirgi o'zgarganlari birinchi. */
export async function listAdminShops(db: Database): Promise<AdminShop[]> {
  await ensureMainShop(db);
  const rows = await db
    .select({ ...summaryColumns, createdAt: shops.createdAt, ownerName: sql<string | null>`${users.name}`.as("owner_name") })
    .from(shops)
    .leftJoin(users, eq(users.id, shops.ownerId))
    .orderBy(sql`${shops.id} = ${MAIN_SHOP_ID} desc`, desc(shops.updatedAt));
  return rows.map(({ createdAt, ownerName, ...row }) => ({ ...toSummary(row), createdAt, ownerName }));
}

/** Do'kon bor (holatidan qat'i nazar), aks holda 404. */
export async function assertShopExists(db: Database, shopId: string): Promise<void> {
  const row = await db.query.shops.findFirst({ where: eq(shops.id, shopId), columns: { id: true } });
  if (!row) throw notFound("Do‘kon topilmadi.");
}

/** Do'kon sahifasi (slug yoki id bo'yicha). Faol bo'lmagan do'kon faqat xodimlariga ko'rinadi. */
export async function getShop(db: Database, slugOrId: string, viewerId: string | null = null): Promise<ShopDetail> {
  await ensureMainShop(db);
  const [row] = await db
    .select({ ...summaryColumns, description: shops.description })
    .from(shops)
    .where(sql`${shops.slug} = ${slugOrId} or ${shops.id} = ${slugOrId}`)
    .limit(1);
  if (!row) throw notFound("Do‘kon topilmadi.");
  if (row.status !== "active") {
    const member = viewerId && row.status !== "deleted"
      ? await db.query.shopMembers.findFirst({ where: and(eq(shopMembers.shopId, row.id), eq(shopMembers.userId, viewerId)), columns: { role: true } })
      : null;
    if (!member) throw notFound("Do‘kon topilmadi.");
  }
  const { description, ...summary } = row;
  const terms = await getPublicSettings(db, row.id);
  return {
    ...toSummary(summary),
    description,
    deliveryFee: terms.deliveryFee,
    freeDeliveryFrom: terms.freeDeliveryFrom,
    deliveryDays: terms.deliveryDays,
    pickupEnabled: terms.pickupEnabled,
    open: terms.open,
  };
}

/**
 * Do'kon ochish arizasi: ochgan kishi egasi bo'ladi, do'kon Bir Ilm admini tasdiqlaguncha vitrinada ko'rinmaydi.
 * Egasi shu orada kitob qo'shib, sozlamalarni to'ldira oladi. `id` — slug (o'zgarmaydi).
 */
export async function createShop(db: Database, userId: string, input: ShopCreateInput): Promise<MyShop> {
  await requireSignedIn(db, userId, "Do‘kon ochish");
  const [owned] = await db.select({ n: sql<number>`count(*)` }).from(shops).where(and(eq(shops.ownerId, userId), ne(shops.status, "deleted")));
  if (Number(owned?.n ?? 0) >= SHOPS_PER_OWNER) throw new ApiException("bad_request", `Bitta hisobdan ${SHOPS_PER_OWNER} tagacha do‘kon ochiladi.`, 400);
  const taken = await db.query.shops.findFirst({ where: sql`${shops.slug} = ${input.slug} or ${shops.id} = ${input.slug}`, columns: { id: true } });
  if (taken || input.slug === MAIN_SHOP_ID) throw new ApiException("validation_failed", "Bu manzil band.", 400, { slug: ["Bu manzil band. Boshqasini tanlang."] });
  const stamp = new Date().toISOString();
  await db.batch([
    db.insert(shops).values({ id: input.slug, ...input, status: "pending", ownerId: userId, createdAt: stamp, updatedAt: stamp }),
    db.insert(shopMembers).values({ shopId: input.slug, userId, role: "owner", addedBy: userId, createdAt: stamp }),
  ]);
  return { id: input.slug, slug: input.slug, name: input.name, status: "pending", role: "owner" };
}

/** Do'kon egasi yoki menejeri: nomi, shiori, tavsifi, rangi. */
export async function updateShop(db: Database, shopId: string, actorId: string, input: ShopPatchInput): Promise<ShopDetail> {
  await requireStore(db, shopId, actorId, "settings");
  if (Object.keys(input).length) await db.update(shops).set({ ...input, updatedAt: new Date().toISOString() }).where(eq(shops.id, shopId));
  return getShop(db, shopId, actorId);
}

/** Bir Ilm admini: tasdiqlash, bloklash, o'chirish (yumshoq) yoki tiklash. Asosiy do'kon doim faol. */
export async function setShopStatus(db: Database, actorId: string, shopId: string, status: ShopStatus): Promise<AdminShop[]> {
  await requireRole(db, actorId, ["admin"], "Do‘kon holatini faqat Bir Ilm admini o‘zgartiradi.");
  if (shopId === MAIN_SHOP_ID && status !== "active") throw new ApiException("bad_request", "Asosiy do‘konni bloklab yoki o‘chirib bo‘lmaydi.", 400);
  const row = await db.query.shops.findFirst({ where: eq(shops.id, shopId), columns: { id: true } });
  if (!row) throw notFound("Do‘kon topilmadi.");
  await db.update(shops).set({ status, updatedAt: new Date().toISOString() }).where(eq(shops.id, shopId));
  return listAdminShops(db);
}
