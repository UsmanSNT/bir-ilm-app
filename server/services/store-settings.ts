/**
 * Do'kon sozlamalari: to'lov rekvizitlari, yetkazish, ish vaqti va avtojavob, tezkor javob shablonlari.
 * Bir Ilm sayt sozlamalari va donat rekvizitlaridan (`site_donation`) alohida jadvalda.
 */
import { asc, eq, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { notFound } from "@/server/http/errors";
import { isWorkingTime, type QuickReply, type QuickReplyInput, type StorePublicSettings, type StoreSettings } from "@/shared/contract";

const { storeQuickReplies, storeSettings } = schema;
const ID = "main";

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

export async function getStoreSettings(db: Database): Promise<StoreSettings> {
  const row = await db.query.storeSettings.findFirst({ where: eq(storeSettings.id, ID) });
  if (!row) return DEFAULT_SETTINGS;
  return Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((key) => [key, row[key as keyof StoreSettings]])) as StoreSettings;
}

export async function saveStoreSettings(db: Database, input: StoreSettings): Promise<StoreSettings> {
  const stamp = new Date().toISOString();
  await db
    .insert(storeSettings)
    .values({ id: ID, ...input, updatedAt: stamp })
    .onConflictDoUpdate({ target: storeSettings.id, set: { ...input, updatedAt: stamp } });
  return getStoreSettings(db);
}

/** Xaridorga: yetkazish shartlari va ish vaqti (rekvizitlar faqat chatda, buyurtma bo'yicha yuboriladi). */
export async function getPublicSettings(db: Database, now = new Date()): Promise<StorePublicSettings> {
  const s = await getStoreSettings(db);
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

export async function listQuickReplies(db: Database): Promise<QuickReply[]> {
  return db
    .select({ id: storeQuickReplies.id, title: storeQuickReplies.title, body: storeQuickReplies.body })
    .from(storeQuickReplies)
    .orderBy(asc(storeQuickReplies.sort), asc(storeQuickReplies.id));
}

export async function addQuickReply(db: Database, input: QuickReplyInput): Promise<QuickReply[]> {
  const [last] = await db.select({ sort: sql<number>`coalesce(max(${storeQuickReplies.sort}), 0)` }).from(storeQuickReplies);
  await db.insert(storeQuickReplies).values({ ...input, sort: Number(last?.sort ?? 0) + 1 });
  return listQuickReplies(db);
}

export async function updateQuickReply(db: Database, id: number, input: QuickReplyInput): Promise<QuickReply[]> {
  const row = await db.query.storeQuickReplies.findFirst({ where: eq(storeQuickReplies.id, id), columns: { id: true } });
  if (!row) throw notFound("Shablon topilmadi.");
  await db.update(storeQuickReplies).set(input).where(eq(storeQuickReplies.id, id));
  return listQuickReplies(db);
}

export async function deleteQuickReply(db: Database, id: number): Promise<QuickReply[]> {
  await db.delete(storeQuickReplies).where(eq(storeQuickReplies.id, id));
  return listQuickReplies(db);
}
