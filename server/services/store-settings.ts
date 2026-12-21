/**
 * Do'kon sozlamalari: to'lov rekvizitlari, yetkazish, ish vaqti va avtojavob, tezkor javob shablonlari.
 * Bir Ilm sayt sozlamalari va donat rekvizitlaridan (`site_donation`) alohida jadvalda.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { notFound } from "@/server/http/errors";
import { isWorkingTime, type QuickReply, type QuickReplyInput, type StorePublicSettings, type StoreSettings } from "@/shared/contract";

const { storeQuickReplies, storeSettings } = schema;

export const DEFAULT_SETTINGS: StoreSettings = {
  bankName: "",
  accountNumber: "",
  accountHolder: "",
  paymentNote: "",
  deliveryFee: 0,
  freeDeliveryFrom: 0,
  deliveryDays: "",
  pickupEnabled: false,
  pickupAddress: "",
  workStart: "09:00",
  workEnd: "21:00",
  autoReply: false,
  autoReplyText: "",
};

/** Do'kon sozlamalari (har do'konga bitta qator, id = shops.id). */
export async function getStoreSettings(db: Database, shopId: string): Promise<StoreSettings> {
  const row = await db.query.storeSettings.findFirst({ where: eq(storeSettings.id, shopId) });
  if (!row) return DEFAULT_SETTINGS;
  return Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((key) => [key, row[key as keyof StoreSettings]])) as StoreSettings;
}

export async function saveStoreSettings(db: Database, shopId: string, input: StoreSettings): Promise<StoreSettings> {
  const stamp = new Date().toISOString();
  await db
    .insert(storeSettings)
    .values({ id: shopId, ...input, updatedAt: stamp })
    .onConflictDoUpdate({ target: storeSettings.id, set: { ...input, updatedAt: stamp } });
  return getStoreSettings(db, shopId);
}

/** Xaridorga: yetkazish shartlari va ish vaqti (rekvizitlar faqat chatda, buyurtma bo'yicha yuboriladi). */
export async function getPublicSettings(db: Database, shopId: string, now = new Date()): Promise<StorePublicSettings> {
  const s = await getStoreSettings(db, shopId);
  return {
    deliveryFee: s.deliveryFee,
    freeDeliveryFrom: s.freeDeliveryFrom,
    deliveryDays: s.deliveryDays,
    pickupEnabled: s.pickupEnabled,
    pickupAddress: s.pickupEnabled ? s.pickupAddress : "",
    workStart: s.workStart,
    workEnd: s.workEnd,
    open: isWorkingTime(s.workStart, s.workEnd, now),
  };
}

// ── Tezkor javoblar ─────────────────────────────────────────────────

export async function listQuickReplies(db: Database, shopId: string): Promise<QuickReply[]> {
  return db
    .select({ id: storeQuickReplies.id, title: storeQuickReplies.title, body: storeQuickReplies.body })
    .from(storeQuickReplies)
    .where(eq(storeQuickReplies.shopId, shopId))
    .orderBy(asc(storeQuickReplies.sort), asc(storeQuickReplies.id));
}

export async function addQuickReply(db: Database, shopId: string, input: QuickReplyInput): Promise<QuickReply[]> {
  const [last] = await db
    .select({ sort: sql<number>`coalesce(max(${storeQuickReplies.sort}), 0)` })
    .from(storeQuickReplies)
    .where(eq(storeQuickReplies.shopId, shopId));
  await db.insert(storeQuickReplies).values({ ...input, shopId, sort: Number(last?.sort ?? 0) + 1 });
  return listQuickReplies(db, shopId);
}

const ownReply = (shopId: string, id: number) => and(eq(storeQuickReplies.id, id), eq(storeQuickReplies.shopId, shopId));

export async function updateQuickReply(db: Database, shopId: string, id: number, input: QuickReplyInput): Promise<QuickReply[]> {
  const row = await db.query.storeQuickReplies.findFirst({ where: ownReply(shopId, id), columns: { id: true } });
  if (!row) throw notFound("Shablon topilmadi.");
  await db.update(storeQuickReplies).set(input).where(ownReply(shopId, id));
  return listQuickReplies(db, shopId);
}

export async function deleteQuickReply(db: Database, shopId: string, id: number): Promise<QuickReply[]> {
  await db.delete(storeQuickReplies).where(ownReply(shopId, id));
  return listQuickReplies(db, shopId);
}
