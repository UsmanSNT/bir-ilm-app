/**
 * Xaridorning do'kon hisobi: profil (ism, telefon, Telegram), bildirishnomalar, manzillar va «Javonim».
 * Bir Ilm profilidan (ism, avatar, tahallus) alohida: biri o'zgarsa, ikkinchisi o'zgarmaydi.
 */
import { and, asc, desc, eq, ne } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { badRequest, notFound } from "@/server/http/errors";
import { requireSignedIn } from "./community";
import { ensureUser } from "./social";
import { activeSalePrice } from "./store-order-view";
import {
  DEFAULT_STORE_PREFS,
  STORE_ADDRESS_LIMIT,
  type AddressInput,
  type AddressPatch,
  type StoreAddress,
  type StoreProfile,
  type StoreProfileInput,
  type WishlistInput,
  type WishlistItem,
} from "@/shared/contract";

const { books, storeAddresses, storeProfiles, storeWishlist } = schema;

// ── Profil ──────────────────────────────────────────────────────────

export async function getStoreProfile(db: Database, userId: string): Promise<StoreProfile> {
  const row = await db.query.storeProfiles.findFirst({ where: eq(storeProfiles.userId, userId) });
  const main = await defaultAddress(db, userId);
  return {
    name: row?.name ?? "",
    phone: row?.phone ?? "",
    telegram: row?.telegram ?? "",
    address: main?.address ?? "",
    prefs: row
      ? { notifyOrders: row.notifyOrders, notifyReplies: row.notifyReplies, notifyPromos: row.notifyPromos, notifyRestock: row.notifyRestock }
      : DEFAULT_STORE_PREFS,
  };
}

export async function saveStoreProfile(db: Database, userId: string, input: StoreProfileInput): Promise<StoreProfile> {
  await requireSignedIn(db, userId, "Do‘kon profili");
  const stamp = new Date().toISOString();
  const fields = { name: input.name, phone: input.phone, telegram: input.telegram, ...input.prefs };
  await db
    .insert(storeProfiles)
    .values({ userId, ...fields, updatedAt: stamp })
    .onConflictDoUpdate({ target: storeProfiles.userId, set: { ...fields, updatedAt: stamp } });
  // Eski mijozlar manzilni profil bilan yuboradi: asosiy manzil yangilanadi (bo'sh — tegilmaydi).
  if (input.address) {
    const main = await defaultAddress(db, userId);
    if (main) await db.update(storeAddresses).set({ address: input.address, updatedAt: stamp }).where(eq(storeAddresses.id, main.id));
    else await db.insert(storeAddresses).values({ userId, label: "Uy", address: input.address, isDefault: true });
  }
  return getStoreProfile(db, userId);
}

// ── Manzillar ───────────────────────────────────────────────────────

async function defaultAddress(db: Database, userId: string): Promise<StoreAddress | null> {
  const [row] = await db
    .select({ id: storeAddresses.id, label: storeAddresses.label, address: storeAddresses.address, isDefault: storeAddresses.isDefault })
    .from(storeAddresses)
    .where(eq(storeAddresses.userId, userId))
    .orderBy(desc(storeAddresses.isDefault), asc(storeAddresses.id))
    .limit(1);
  return row ?? null;
}

export async function listAddresses(db: Database, userId: string): Promise<StoreAddress[]> {
  return db
    .select({ id: storeAddresses.id, label: storeAddresses.label, address: storeAddresses.address, isDefault: storeAddresses.isDefault })
    .from(storeAddresses)
    .where(eq(storeAddresses.userId, userId))
    .orderBy(desc(storeAddresses.isDefault), asc(storeAddresses.id));
}

export async function addAddress(db: Database, userId: string, input: AddressInput): Promise<StoreAddress[]> {
  await requireSignedIn(db, userId, "Manzil saqlash");
  const existing = await listAddresses(db, userId);
  if (existing.length >= STORE_ADDRESS_LIMIT) throw badRequest(`Ko‘pi bilan ${STORE_ADDRESS_LIMIT} ta manzil saqlanadi.`);
  // Birinchi manzil har doim asosiy.
  const isDefault = input.isDefault || existing.length === 0;
  if (isDefault) await db.update(storeAddresses).set({ isDefault: false }).where(eq(storeAddresses.userId, userId));
  await db.insert(storeAddresses).values({ userId, label: input.label, address: input.address, isDefault });
  return listAddresses(db, userId);
}

export async function updateAddress(db: Database, userId: string, id: number, input: AddressPatch): Promise<StoreAddress[]> {
  const row = await db.query.storeAddresses.findFirst({ where: and(eq(storeAddresses.id, id), eq(storeAddresses.userId, userId)) });
  if (!row) throw notFound("Manzil topilmadi.");
  if (input.isDefault) await db.update(storeAddresses).set({ isDefault: false }).where(and(eq(storeAddresses.userId, userId), ne(storeAddresses.id, id)));
  // Asosiy manzilni «asosiy emas» qilib bo'lmaydi: boshqasini asosiy qilish kerak.
  const isDefault = input.isDefault === false && row.isDefault ? true : input.isDefault;
  await db
    .update(storeAddresses)
    .set({ label: input.label, address: input.address, isDefault, updatedAt: new Date().toISOString() })
    .where(eq(storeAddresses.id, id));
  return listAddresses(db, userId);
}

export async function deleteAddress(db: Database, userId: string, id: number): Promise<StoreAddress[]> {
  const row = await db.query.storeAddresses.findFirst({ where: and(eq(storeAddresses.id, id), eq(storeAddresses.userId, userId)) });
  if (!row) throw notFound("Manzil topilmadi.");
  await db.delete(storeAddresses).where(eq(storeAddresses.id, id));
  // Asosiy manzil o'chsa — eng eskisi asosiy bo'ladi.
  if (row.isDefault) {
    const next = await defaultAddress(db, userId);
    if (next) await db.update(storeAddresses).set({ isDefault: true }).where(eq(storeAddresses.id, next.id));
  }
  return listAddresses(db, userId);
}

// ── Javonim ─────────────────────────────────────────────────────────

export async function listWishlist(db: Database, userId: string): Promise<WishlistItem[]> {
  return db
    .select({ bookId: storeWishlist.bookId, notify: storeWishlist.notify, priceAtSave: storeWishlist.priceAtSave, savedAt: storeWishlist.createdAt })
    .from(storeWishlist)
    .innerJoin(books, eq(books.id, storeWishlist.bookId))
    .where(and(eq(storeWishlist.userId, userId), eq(books.kind, "store")))
    .orderBy(desc(storeWishlist.createdAt));
}

/** Saqlash/olib tashlash. Mehmon ham saqlay oladi (savat kabi) — kirgach hisobida qoladi. */
export async function setWishlist(db: Database, userId: string, input: WishlistInput): Promise<WishlistItem[]> {
  if (!input.saved) {
    await db.delete(storeWishlist).where(and(eq(storeWishlist.userId, userId), eq(storeWishlist.bookId, input.bookId)));
    return listWishlist(db, userId);
  }
  const book = await db.query.books.findFirst({ where: and(eq(books.id, input.bookId), eq(books.kind, "store")), columns: { price: true, salePrice: true, saleUntil: true } });
  if (!book) throw notFound("Kitob topilmadi.");
  await ensureUser(db, userId);
  const price = activeSalePrice(book) || book.price;
  await db
    .insert(storeWishlist)
    .values({ userId, bookId: input.bookId, priceAtSave: price, notify: input.notify ?? false })
    .onConflictDoUpdate({ target: [storeWishlist.userId, storeWishlist.bookId], set: input.notify === undefined ? { userId } : { notify: input.notify } });
  return listWishlist(db, userId);
}
