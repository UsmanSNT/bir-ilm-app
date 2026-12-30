/**
 * Do'kon chati: xaridor ↔ do'kon xodimlari yozishmasi.
 *
 * - Kitob bozori: har do'kon o'z xaridorlari bilan alohida yozishadi (`shop_id`). Xodim faqat o'z do'konini ko'radi.
 * - Umumiy savollar: har (do'kon, xaridor) juftligiga bitta yozishma (`store_threads`, xabarlar `store_messages` da, `order_id` NULL).
 * - Har bir buyurtma alohida yozishma: xabarlar `order_id` bilan bog'lanadi, hisoblagichlar `store_orders`da.
 * - To'lov ilovada emas: xodim rekvizitlar kartasini yuboradi, xaridor chek rasmini yuboradi; chek
 *   tasdiqlansa buyurtma holati o'zi «To'lov tasdiqlandi» ga o'tadi.
 * - Yozishma xodimga biriktiriladi (birinchi javob bergan xodimga avtomatik), «hal qilingan» bo'ladi;
 *   xaridor yangi xabar yozsa qayta ochiladi.
 * - O'qildi belgisi: har tomon o'qigan oxirgi xabar id si (`user_read_id`, `admin_read_id`).
 * - Ish vaqtidan tashqari avtojavob (do'kon sozlamalarida yoqilsa): yozishmaga 6 soatda ko'pi bilan bir marta.
 * - Muallif o'z xabarini o'chira oladi (matn, rasm, rekvizit), matnini tahrirlay oladi; o'chirilgani o'rnida ikki tomonda ham
 *   «Xabar o‘chirildi» qoladi. Buyurtma, holat, chek va tizim xabarlari — hisob-kitob izi, ular o'zgarmaydi.
 * - Rasmlar diskda: BIR_ILM_MEDIA_DIR/store-chat/<xaridor-id>/<fayl>; faqat egasi va do'kon xodimlari ko'radi.
 */
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, badRequest, notFound } from "@/server/http/errors";
import { mediaRoot } from "./books";
import { requireSignedIn } from "./community";
import { getStoreSettings } from "./store-settings";
import { requireStore, staffIds } from "./store-staff";
import { orderDetailsText, withItems, type OrderRow, type OrderTextSource } from "./store-order-view";
import type {
  AdminConversation,
  AdminInbox,
  AdminInboxFilter,
  AdminStoreChat,
  ConversationKey,
  ConversationPatch,
  OrderStatus,
  ReceiptDecision,
  Requisites,
  StoreAttention,
  StoreChat,
  StoreInbox,
  StoreInboxItem,
  StoreMessage,
  StoreMessageInput,
  StoreOrder,
  StoreThread,
} from "@/shared/contract";
import { ADMIN_INBOX_FILTERS, MAIN_SHOP_ID, formatPrice, isWorkingTime, ORDER_STATUS_LABELS, STORE_CHAT_IMAGE_TYPES, STORE_LIMITS } from "@/shared/contract";

const { books, shops, storeMessages, storeOrders, storeThreads, users } = schema;
type MessageRow = typeof storeMessages.$inferSelect;
type Meta = { requisites?: Requisites; via?: "ai"; auto?: true };

export const CHAT_USER_PATTERN = /^[A-Za-z0-9_-]{1,96}$/;
export const CHAT_FILE_PATTERN = /^[a-z0-9]{12,40}\.(jpg|png|webp)$/;
const MAX_MESSAGES = 300;
const AUTO_REPLY_GAP_MS = 6 * 60 * 60 * 1000;
export const IMAGE_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function chatDir(userId: string): string {
  if (!CHAT_USER_PATTERN.test(userId)) throw notFound("Topilmadi.");
  return path.join(mediaRoot(), "store-chat", userId);
}

function readMeta(raw: string | null): Meta {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Meta;
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

const DELETED_BODY = "Xabar o‘chirildi";
const DELETABLE: readonly MessageRow["kind"][] = ["text", "image", "requisites"];

/** Kim ko'ryapti: tahrirlash va o'chirish huquqi shunga qarab belgilanadi. */
type Viewer = { side: "user" | "admin"; id: string };

function toMessage(row: MessageRow, viewer: Viewer | null): StoreMessage {
  const meta = readMeta(row.meta);
  const own = viewer !== null && row.sender === viewer.side && row.senderId === viewer.id && !row.deleted;
  return {
    id: row.id,
    sender: row.sender,
    kind: row.kind,
    body: row.body,
    receiptStatus: row.receiptStatus ?? null,
    requisites: meta.requisites ?? null,
    viaAi: meta.via === "ai",
    auto: meta.auto === true,
    orderId: row.orderId,
    bookId: row.bookId,
    bookTitle: row.bookTitle,
    imageUrl: row.imageFile ? `/media/store-chat/${row.userId}/${row.imageFile}` : null,
    createdAt: row.createdAt,
    edited: row.changedAt !== null && !row.deleted,
    deleted: row.deleted,
    canEdit: own && row.kind === "text",
    canDelete: own && DELETABLE.includes(row.kind),
  };
}

export function preview(kind: MessageRow["kind"], body: string): string {
  if (kind === "image") return body ? `📷 ${body}`.slice(0, 120) : "📷 Rasm";
  if (kind === "receipt") return "🧾 To‘lov cheki";
  if (kind === "requisites") return "💳 To‘lov rekvizitlari";
  if (kind === "order") return `🛒 ${body.split("\n")[0]}`.slice(0, 120);
  return body.replace(/\s+/g, " ").slice(0, 120);
}

type NewMessage = {
  shopId: string;
  userId: string;
  sender: "user" | "admin";
  senderId: string;
  kind: MessageRow["kind"];
  body: string;
  orderId?: string | null;
  bookId?: string | null;
  bookTitle?: string | null;
  imageFile?: string | null;
  meta?: Meta | null;
  receiptStatus?: MessageRow["receiptStatus"];
};

/** Xodimning oddiy javobi (holat/tizim xabari emas) yozishmani unga biriktiradi — agar hali hech kimga biriktirilmagan bo'lsa. */
const claims = (message: NewMessage) => message.sender === "admin" && (message.kind === "text" || message.kind === "image" || message.kind === "requisites") && !message.meta?.auto;

/**
 * Xabar + yozishma holati — bitta batch uchun (ikkita statement).
 * Buyurtma xabari: buyurtma qatori yangilanadi, umumiy yozishma tegilmaydi.
 * Yozgan tomon o'z yozishmasini o'qigan hisoblanadi (o'qildi belgisi oxirgi xabarga suriladi).
 */
function messageStatements(db: Database, message: NewMessage) {
  const stamp = new Date().toISOString();
  const fromUser = message.sender === "user";
  const insert = db.insert(storeMessages).values({
    shopId: message.shopId,
    userId: message.userId,
    sender: message.sender,
    senderId: message.senderId,
    kind: message.kind,
    body: message.body,
    meta: message.meta ? JSON.stringify(message.meta) : null,
    receiptStatus: message.receiptStatus ?? null,
    orderId: message.orderId ?? null,
    bookId: message.bookId ?? null,
    bookTitle: message.bookTitle ?? null,
    imageFile: message.imageFile ?? null,
    createdAt: stamp,
  });

  if (message.orderId) {
    const lastId = sql`(select coalesce(max(id), 0) from store_messages where order_id = ${message.orderId})`;
    const set = fromUser
      ? { adminUnread: sql`${storeOrders.adminUnread} + 1`, userReadId: lastId, resolved: false }
      : {
          userUnread: sql`${storeOrders.userUnread} + 1`,
          adminReadId: lastId,
          ...(claims(message) ? { assigneeId: sql`coalesce(${storeOrders.assigneeId}, ${message.senderId})` } : {}),
        };
    return [insert, db.update(storeOrders).set(set).where(eq(storeOrders.id, message.orderId))] as const;
  }

  const lastPreview = preview(message.kind, message.body);
  const lastId = sql`(select coalesce(max(id), 0) from store_messages where shop_id = ${message.shopId} and user_id = ${message.userId} and order_id is null)`;
  return [
    insert,
    db
      .insert(storeThreads)
      .values({
        shopId: message.shopId,
        userId: message.userId,
        createdAt: stamp,
        lastMessageAt: stamp,
        lastPreview,
        adminUnread: fromUser ? 1 : 0,
        userUnread: fromUser ? 0 : 1,
        assigneeId: claims(message) ? message.senderId : null,
      })
      .onConflictDoUpdate({
        target: [storeThreads.shopId, storeThreads.userId],
        set: fromUser
          ? { lastMessageAt: stamp, lastPreview, adminUnread: sql`${storeThreads.adminUnread} + 1`, userReadId: lastId, resolved: false }
          : {
              lastMessageAt: stamp,
              lastPreview,
              userUnread: sql`${storeThreads.userUnread} + 1`,
              adminReadId: lastId,
              ...(claims(message) ? { assigneeId: sql`coalesce(${storeThreads.assigneeId}, ${message.senderId})` } : {}),
            },
      }),
  ] as const;
}

/** Buyurtma yaratilganda uning yozishmasiga birinchi xabar (placeOrder batch'iga qo'shiladi). */
export function orderMessageStatements(db: Database, userId: string, order: OrderTextSource & { shopId: string }) {
  // Ilova kartani buyurtma ma'lumotidan chizadi; matn — ro'yxatdagi ko'rinish va eski mijozlar uchun.
  return messageStatements(db, { shopId: order.shopId, userId, sender: "user", senderId: userId, kind: "order", body: orderDetailsText(order), orderId: order.id });
}

/**
 * Buyurtma holati o'zgarganda shu buyurtma yozishmasiga tizim xabari (batch'ga qo'shiladi).
 * Xaridor bekor qilsa — `sender` "user" (xodimlarga yangi xabar bo'lib ko'rinadi, yozishma qayta ochiladi), sababi bilan.
 */
export function orderStatusStatements(
  db: Database,
  actorId: string,
  order: { id: string; userId: string; shopId: string },
  status: OrderStatus,
  sender: "user" | "admin" = "admin",
  reason = "",
) {
  const byBuyer = sender === "user" && status === "cancelled";
  return messageStatements(db, {
    shopId: order.shopId,
    userId: order.userId,
    sender,
    senderId: actorId,
    kind: "status",
    body: byBuyer ? `Xaridor buyurtmani bekor qildi${reason ? `\nSabab: ${reason}` : ""}` : `Holat: ${ORDER_STATUS_LABELS[status]}`,
    orderId: order.id,
  });
}

// ── Cheklov: spam va tez-tez yuborishdan ────────────────────────────

const sent = new Map<string, number[]>();

function limitSend(userId: string, now = Date.now()): void {
  const recent = (sent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= STORE_LIMITS.chatPerMinute) {
    throw new ApiException("rate_limited", "Xabarlar juda tez yuborilmoqda. Bir daqiqadan keyin yozing.", 429);
  }
  sent.set(userId, [...recent, now]);
  if (sent.size > 5_000) for (const [key, times] of sent) if (!times.some((t) => now - t < 60_000)) sent.delete(key);
}

// ── Yordamchilar ────────────────────────────────────────────────────

const threadOf = (shopId: string, userId: string) => and(eq(storeThreads.shopId, shopId), eq(storeThreads.userId, userId));

/** Xaridor yozishi mumkin bo'lgan do'kon: mavjud, bloklanmagan va o'chirilmagan. */
async function openShop(db: Database, shopId: string): Promise<void> {
  const row = await db.query.shops.findFirst({ where: eq(shops.id, shopId), columns: { status: true } });
  if (!row || row.status === "suspended" || row.status === "deleted") throw notFound("Do‘kon topilmadi.");
}

/** Buyurtma shu xaridorniki bo'lsa qaytaradi; boshqasining buyurtmasi "topilmadi" deb ko'rinadi. */
async function ownOrderRow(db: Database, userId: string, orderId: string): Promise<OrderRow> {
  const row = await db.query.storeOrders.findFirst({ where: and(eq(storeOrders.id, orderId), eq(storeOrders.userId, userId)) });
  if (!row) throw notFound("Buyurtma topilmadi.");
  return row;
}

async function orderSnapshot(db: Database, orderId: string): Promise<StoreOrder | null> {
  const row = await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId) });
  if (!row) return null;
  const [order] = await withItems(db, [row]);
  return order;
}

async function readMessages(db: Database, shopId: string, userId: string, after: number, orderId: string | null, viewer: Viewer): Promise<StoreMessage[]> {
  const rows = await db
    .select()
    .from(storeMessages)
    .where(and(
      eq(storeMessages.shopId, shopId),
      eq(storeMessages.userId, userId),
      gt(storeMessages.id, after),
      orderId ? eq(storeMessages.orderId, orderId) : isNull(storeMessages.orderId),
    ))
    .orderBy(after > 0 ? asc(storeMessages.id) : desc(storeMessages.id))
    .limit(MAX_MESSAGES);
  // Birinchi yuklashda oxirgi MAX_MESSAGES ta, vaqt bo'yicha o'sish tartibida.
  return (after > 0 ? rows : rows.reverse()).map((row) => toMessage(row, viewer));
}

const lastIdOf = (messages: StoreMessage[], fallback: number) => messages.reduce((max, m) => Math.max(max, m.id), fallback);

async function insertMessage(db: Database, message: NewMessage): Promise<StoreMessage> {
  const [insert, update] = messageStatements(db, message);
  const [row] = await insert.returning();
  await update;
  return toMessage(row, { side: message.sender, id: message.senderId });
}

/**
 * Ish vaqtidan tashqari avtojavob: sozlamada yoqilgan, matni bor va shu yozishmaga yaqinda yuborilmagan bo'lsa.
 * Javob do'kon nomidan (`senderId` — "store"), yozishmani hech kimga biriktirmaydi.
 */
async function autoReply(db: Database, shopId: string, userId: string, orderId: string | null, now = new Date()): Promise<StoreMessage | null> {
  const settings = await getStoreSettings(db, shopId);
  if (!settings.autoReply || !settings.autoReplyText || isWorkingTime(settings.workStart, settings.workEnd, now)) return null;
  const last = orderId
    ? (await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId), columns: { autoRepliedAt: true } }))?.autoRepliedAt
    : (await db.query.storeThreads.findFirst({ where: threadOf(shopId, userId), columns: { autoRepliedAt: true } }))?.autoRepliedAt;
  if (last && now.getTime() - new Date(last).getTime() < AUTO_REPLY_GAP_MS) return null;
  const stamp = now.toISOString();
  if (orderId) await db.update(storeOrders).set({ autoRepliedAt: stamp }).where(eq(storeOrders.id, orderId));
  else await db.update(storeThreads).set({ autoRepliedAt: stamp }).where(threadOf(shopId, userId));
  return insertMessage(db, { shopId, userId, sender: "admin", senderId: "store", kind: "text", body: settings.autoReplyText, orderId, meta: { auto: true } });
}

// ── Xaridor ─────────────────────────────────────────────────────────

/**
 * Xaridorning yozishmasi: umumiy (`orderId` yo'q) yoki bitta buyurtmaniki.
 * Ochilganda admin javoblari o'qilgan bo'ladi. `readId` — xodimlar o'qigan oxirgi xabar.
 */
export async function getUserChat(db: Database, userId: string, after = 0, orderId: string | null = null, shopId: string = MAIN_SHOP_ID): Promise<StoreChat> {
  if (orderId) {
    const row = await ownOrderRow(db, userId, orderId);
    const messages = await readMessages(db, row.shopId, userId, after, orderId, { side: "user", id: userId });
    const order = await orderSnapshot(db, orderId);
    const unread = order?.userUnread ?? 0;
    const readTo = lastIdOf(messages, row.userReadId);
    if (unread > 0 || readTo > row.userReadId) await db.update(storeOrders).set({ userUnread: 0, userReadId: readTo }).where(eq(storeOrders.id, orderId));
    return { messages, unread, order: order && { ...order, userUnread: 0 }, readId: row.adminReadId };
  }
  const messages = await readMessages(db, shopId, userId, after, null, { side: "user", id: userId });
  const thread = await db.query.storeThreads.findFirst({ where: threadOf(shopId, userId), columns: { userUnread: true, userReadId: true, adminReadId: true } });
  const unread = thread?.userUnread ?? 0;
  if (thread) {
    const readTo = lastIdOf(messages, thread.userReadId);
    if (unread > 0 || readTo > thread.userReadId) await db.update(storeThreads).set({ userUnread: 0, userReadId: readTo }).where(threadOf(shopId, userId));
  }
  return { messages, unread, order: null, readId: thread?.adminReadId ?? 0 };
}

/**
 * Xaridorning barcha yozishmalari: «Umumiy savollar» va har buyurtma alohida.
 * O'qilmaganlar (yuqorida) va so'nggi xabar bo'yicha tartiblanadi. Xabarlarni o'qilgan qilmaydi.
 */
export async function getUserInbox(db: Database, userId: string): Promise<StoreInbox> {
  const threads = await db
    .select({
      shopId: storeThreads.shopId,
      shopName: shops.name,
      lastPreview: storeThreads.lastPreview,
      lastMessageAt: storeThreads.lastMessageAt,
      userUnread: storeThreads.userUnread,
    })
    .from(storeThreads)
    .innerJoin(shops, eq(shops.id, storeThreads.shopId))
    .where(eq(storeThreads.userId, userId));
  // Asosiy do'kon bilan «Umumiy savollar» har doim ko'rinadi (yozishma hali bo'lmasa ham).
  if (!threads.some((t) => t.shopId === MAIN_SHOP_ID)) {
    const main = await db.query.shops.findFirst({ where: eq(shops.id, MAIN_SHOP_ID), columns: { name: true } });
    threads.unshift({ shopId: MAIN_SHOP_ID, shopName: main?.name ?? "Bir Ilm do‘koni", lastPreview: "", lastMessageAt: null as unknown as string, userUnread: 0 });
  }
  const orderRows = await db
    .select()
    .from(storeOrders)
    .where(eq(storeOrders.userId, userId))
    .orderBy(desc(storeOrders.createdAt))
    .limit(200);
  const orders = await withItems(db, orderRows);
  const lastByOrder = await lastOrderMessages(db, orders.map((o) => o.id));

  const items: StoreInboxItem[] = [
    // Asosiy do'kon kaliti eski mijozlar uchun "general" bo'lib qoladi.
    ...threads.map((thread) => ({
      key: thread.shopId === MAIN_SHOP_ID ? "general" : `general:${thread.shopId}`,
      kind: "general" as const,
      shopId: thread.shopId,
      shopName: thread.shopName,
      order: null,
      preview: thread.lastPreview,
      lastAt: thread.lastMessageAt ?? null,
      unread: thread.userUnread,
    })),
    ...orders.map((order) => {
      const last = lastByOrder.get(order.id);
      return {
        key: order.id,
        kind: "order" as const,
        shopId: order.shopId,
        shopName: order.shopName,
        order,
        preview: last ? preview(last.kind, last.body) : "",
        lastAt: last?.createdAt ?? order.createdAt,
        unread: order.userUnread,
      };
    }),
  ];
  items.sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || (b.lastAt ?? "").localeCompare(a.lastAt ?? ""));
  const unread = items.reduce((sum, item) => sum + item.unread, 0);
  return { items, unread };
}

/** Har buyurtmaning so'nggi xabari: id bo'yicha eng katta qator. */
async function lastOrderMessages(db: Database, orderIds: string[]): Promise<Map<string, MessageRow>> {
  if (!orderIds.length) return new Map();
  const lastIds = await db
    .select({ id: sql<number>`max(${storeMessages.id})` })
    .from(storeMessages)
    .where(and(isNotNull(storeMessages.orderId), inArray(storeMessages.orderId, orderIds)))
    .groupBy(storeMessages.orderId);
  const rows = lastIds.length ? await db.select().from(storeMessages).where(inArray(storeMessages.id, lastIds.map((r) => Number(r.id)))) : [];
  return new Map(rows.map((row) => [row.orderId!, row]));
}

/** Har xaridorning umumiy (buyurtmasiz) yozishmasidagi so'nggi xabar. */
async function lastGeneralMessages(db: Database, shopId: string, userIds: string[]): Promise<Map<string, MessageRow>> {
  if (!userIds.length) return new Map();
  const lastIds = await db
    .select({ id: sql<number>`max(${storeMessages.id})` })
    .from(storeMessages)
    .where(and(eq(storeMessages.shopId, shopId), isNull(storeMessages.orderId), inArray(storeMessages.userId, userIds)))
    .groupBy(storeMessages.userId);
  const rows = lastIds.length ? await db.select().from(storeMessages).where(inArray(storeMessages.id, lastIds.map((r) => Number(r.id)))) : [];
  return new Map(rows.map((row) => [row.userId, row]));
}

/** So'nggi xabar kimniki: avtojavob xodim javobi hisoblanmaydi. */
function lastByOf(row: MessageRow | undefined): AdminConversation["lastBy"] {
  if (!row) return null;
  if (row.sender === "user") return "buyer";
  return readMeta(row.meta).auto ? "auto" : "staff";
}

/** Xaridorga belgi uchun: umumiy yozishma va barcha buyurtmalardagi o'qilmaganlar (xabarlarni o'qilgan qilmaydi). */
export async function userUnreadCount(db: Database, userId: string): Promise<number> {
  const [thread] = await db
    .select({ userUnread: sql<number>`coalesce(sum(${storeThreads.userUnread}), 0)` })
    .from(storeThreads)
    .where(eq(storeThreads.userId, userId));
  const [orders] = await db
    .select({ total: sql<number>`coalesce(sum(${storeOrders.userUnread}), 0)` })
    .from(storeOrders)
    .where(eq(storeOrders.userId, userId));
  return Number(thread?.userUnread ?? 0) + Number(orders?.total ?? 0);
}

/** Xaridor xabari. Ish vaqtidan tashqarida avtojavob ham qaytadi (ikkalasi tartib bilan). */
export async function sendUserMessage(db: Database, userId: string, input: StoreMessageInput): Promise<StoreMessage> {
  await requireSignedIn(db, userId, "Admin bilan yozishish");
  limitSend(userId);
  const meta: Meta | null = input.via === "ai" ? { via: "ai" } : null;
  let message: StoreMessage;
  let shopId = input.shopId ?? MAIN_SHOP_ID;
  if (input.orderId) {
    shopId = (await ownOrderRow(db, userId, input.orderId)).shopId;
    message = await insertMessage(db, { shopId, userId, sender: "user", senderId: userId, kind: "text", body: input.body, orderId: input.orderId, meta });
  } else {
    let bookTitle: string | null = null;
    if (input.bookId) {
      const book = await db.query.books.findFirst({ where: eq(books.id, input.bookId), columns: { title: true, shopId: true } });
      if (!book) throw notFound("Kitob topilmadi.");
      bookTitle = book.title;
      // Kitob haqidagi savol — kitobni sotayotgan do'konga.
      if (!input.shopId && book.shopId) shopId = book.shopId;
    }
    await openShop(db, shopId);
    message = await insertMessage(db, { shopId, userId, sender: "user", senderId: userId, kind: "text", body: input.body, bookId: input.bookId ?? null, bookTitle, meta });
  }
  await autoReply(db, shopId, userId, input.orderId ?? null);
  return message;
}

// ── Xabarni tahrirlash va o'chirish ─────────────────────────────────

/** Faqat muallifning o'zi; do'kon javobi bo'lsa — hali ham shu do'konda chat huquqi bor xodim. */
async function ownMessage(db: Database, actorId: string, messageId: number): Promise<MessageRow> {
  const row = await db.query.storeMessages.findFirst({ where: and(eq(storeMessages.id, messageId), eq(storeMessages.senderId, actorId)) });
  if (!row || row.deleted) throw notFound("Xabar topilmadi.");
  if (row.sender === "admin") await requireStore(db, row.shopId, actorId, "chat");
  return row;
}

async function changeMessage(db: Database, row: MessageRow, set: Partial<MessageRow>, lastPreview: string): Promise<StoreMessage> {
  const lastId = sql`(select max(id) from store_messages where shop_id = ${row.shopId} and user_id = ${row.userId} and order_id is null)`;
  await db.batch([
    db.update(storeMessages).set({ ...set, changedAt: new Date().toISOString() }).where(and(eq(storeMessages.id, row.id), eq(storeMessages.deleted, false))),
    // Umumiy yozishmaning so'nggi xabari bo'lsa — ro'yxatdagi matn ham yangilanadi (buyurtmalarda u xabarning o'zidan o'qiladi).
    ...(row.orderId ? [] : [db.update(storeThreads).set({ lastPreview }).where(and(threadOf(row.shopId, row.userId), sql`${lastId} = ${row.id}`))]),
  ]);
  const fresh = await db.query.storeMessages.findFirst({ where: eq(storeMessages.id, row.id) });
  return toMessage(fresh!, { side: row.sender, id: row.senderId });
}

export async function editMessage(db: Database, actorId: string, messageId: number, body: string): Promise<StoreMessage> {
  const row = await ownMessage(db, actorId, messageId);
  if (row.kind !== "text") throw badRequest("Faqat matnli xabar tahrirlanadi.");
  if (row.body === body) return toMessage(row, { side: row.sender, id: actorId });
  return changeMessage(db, row, { body }, preview("text", body));
}

export async function deleteMessage(db: Database, actorId: string, messageId: number): Promise<StoreMessage> {
  const row = await ownMessage(db, actorId, messageId);
  if (!DELETABLE.includes(row.kind)) throw badRequest("Bu xabarni o‘chirib bo‘lmaydi.");
  const message = await changeMessage(db, row, { kind: "text", body: DELETED_BODY, meta: null, bookId: null, bookTitle: null, imageFile: null, deleted: true }, DELETED_BODY);
  if (row.imageFile) await unlink(path.join(chatDir(row.userId), row.imageFile)).catch(() => undefined);
  return message;
}

// ── Rasm va chek ────────────────────────────────────────────────────

export function hasImageSignature(mime: string, head: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (mime === "image/jpeg") return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (mime === "image/png") return head[0] === 0x89 && ascii(1, 4) === "PNG";
  if (mime === "image/webp") return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  return false;
}

/**
 * Rasmni diskka yozadi va xabar yaratadi. `sender` admin bo'lsa, `userId` — xaridor. `orderId` — buyurtma yozishmasi.
 * `receipt` — xaridorning to'lov cheki (faqat buyurtma yozishmasida): xodim tasdiqlaguncha «tekshirilmoqda».
 */
export async function sendImage(
  db: Database,
  actorId: string,
  sender: "user" | "admin",
  userId: string,
  mime: string,
  bytes: Uint8Array,
  caption = "",
  orderId: string | null = null,
  receipt = false,
  shopId: string = MAIN_SHOP_ID,
): Promise<StoreMessage> {
  if (sender === "user") await requireSignedIn(db, actorId, "Rasm yuborish");
  if (!(STORE_CHAT_IMAGE_TYPES as readonly string[]).includes(mime)) throw badRequest("Faqat JPG, PNG yoki WebP rasm yuboring.");
  if (!bytes.length) throw badRequest("Rasm bo'sh.");
  if (bytes.length > STORE_LIMITS.chatImageBytes) throw new ApiException("bad_request", "Rasm 5 MB dan oshmasin.", 413);
  if (!hasImageSignature(mime, bytes.subarray(0, 16))) throw badRequest("Fayl rasm emas.");
  if (!(await db.query.users.findFirst({ where: eq(users.id, userId), columns: { id: true } }))) throw notFound("Xaridor topilmadi.");
  const order = orderId ? await ownOrderRow(db, userId, orderId) : null;
  // Buyurtma yozishmasida — buyurtma do'koni. Xodim faqat o'z do'koni buyurtmasiga yozadi.
  if (order && sender === "admin" && order.shopId !== shopId) throw notFound("Buyurtma topilmadi.");
  if (order) shopId = order.shopId;
  else if (sender === "user") await openShop(db, shopId);
  else await existingThread(db, shopId, userId);
  const isReceipt = receipt && sender === "user" && order !== null;
  if (receipt && !isReceipt) throw badRequest("Chek faqat buyurtma yozishmasida yuboriladi.");
  // Bekor qilingan buyurtmaga chek qabul qilinmaydi (xaridor o'zi bekor qilgan bo'lishi mumkin).
  if (isReceipt && order.status === "cancelled") throw badRequest("Buyurtma bekor qilingan — chek kerak emas.");
  limitSend(actorId);

  const file = `${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 20)}.${IMAGE_EXT[mime]}`;
  const dir = chatDir(userId);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, file), bytes);
  const message = await insertMessage(db, {
    shopId,
    userId,
    sender,
    senderId: actorId,
    kind: isReceipt ? "receipt" : "image",
    body: caption.trim().slice(0, STORE_LIMITS.chatBody),
    imageFile: file,
    orderId,
    receiptStatus: isReceipt ? "pending" : null,
  });
  if (sender === "user") await autoReply(db, shopId, userId, orderId);
  return message;
}

/**
 * Xodim chekni tekshiradi. Tasdiqlansa: chek «tasdiqlandi», yangi buyurtma «To'lov tasdiqlandi» holatiga o'tadi.
 * Rad etilsa: sabab bilan tizim xabari, buyurtma holati o'zgarmaydi (xaridor qayta yuborishi mumkin).
 */
export async function reviewReceipt(db: Database, shopId: string, actorId: string, messageId: number, input: ReceiptDecision): Promise<{ message: StoreMessage; order: StoreOrder | null }> {
  const row = await db.query.storeMessages.findFirst({ where: and(eq(storeMessages.id, messageId), eq(storeMessages.shopId, shopId)) });
  if (!row || row.kind !== "receipt" || !row.orderId) throw notFound("Chek topilmadi.");
  if (row.receiptStatus !== "pending") throw badRequest("Bu chek allaqachon ko‘rib chiqilgan.");
  const order = await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, row.orderId) });
  if (!order) throw notFound("Buyurtma topilmadi.");

  const approve = input.decision === "approve";
  const body = approve ? "To‘lov cheki tasdiqlandi" : `To‘lov cheki rad etildi${input.reason ? `: ${input.reason}` : ""}`;
  const confirm = approve && order.status === "new";
  await db.batch([
    db.update(storeMessages).set({ receiptStatus: approve ? "approved" : "rejected" }).where(eq(storeMessages.id, messageId)),
    ...messageStatements(db, { shopId: order.shopId, userId: order.userId, sender: "admin", senderId: actorId, kind: "system", body, orderId: order.id }),
    ...(confirm
      ? [
          db.update(storeOrders).set({ status: "confirmed", updatedAt: new Date().toISOString() }).where(eq(storeOrders.id, order.id)),
          ...orderStatusStatements(db, actorId, order, "confirmed"),
        ]
      : []),
  ]);
  const fresh = await db.query.storeMessages.findFirst({ where: eq(storeMessages.id, messageId) });
  return { message: toMessage(fresh!, null), order: await orderSnapshot(db, order.id) };
}

/** To'lov rekvizitlari kartasi: do'kon sozlamalaridan (Bir Ilm donat rekvizitlaridan emas), buyurtma summasi bilan. */
export async function sendRequisites(db: Database, shopId: string, actorId: string, userId: string, orderId: string | null): Promise<StoreMessage> {
  const settings = await getStoreSettings(db, shopId);
  if (!settings.accountNumber) throw badRequest("Avval do‘kon sozlamalarida to‘lov rekvizitlarini kiriting.");
  let amount: number | null = null;
  if (orderId) {
    const order = await orderSnapshot(db, orderId);
    if (!order || order.userId !== userId || order.shopId !== shopId) throw notFound("Buyurtma topilmadi.");
    amount = order.total;
  } else {
    await existingThread(db, shopId, userId);
  }
  limitSend(actorId);
  const requisites: Requisites = { bank: settings.bankName, account: settings.accountNumber, holder: settings.accountHolder, amount, note: settings.paymentNote };
  const body = [
    "To‘lov rekvizitlari",
    settings.bankName,
    settings.accountNumber,
    settings.accountHolder && `Qabul qiluvchi: ${settings.accountHolder}`,
    amount !== null && `Summa: ${formatPrice(amount)}`,
    settings.paymentNote,
  ].filter(Boolean).join("\n");
  return insertMessage(db, { shopId, userId, sender: "admin", senderId: actorId, kind: "requisites", body, orderId, meta: { requisites } });
}

// ── Xodimlar ────────────────────────────────────────────────────────

async function existingThread(db: Database, shopId: string, userId: string) {
  const thread = await db.query.storeThreads.findFirst({ where: threadOf(shopId, userId) });
  if (!thread) throw notFound("Yozishma topilmadi.");
  return thread;
}

/** Eski ro'yxat (umumiy savollar): eski mijozlar uchun. Yangi ekranlar `listAdminInbox` dan foydalanadi. */
export async function listThreads(db: Database, shopId: string): Promise<StoreThread[]> {
  return db
    .select({
      userId: storeThreads.userId,
      name: users.name,
      lastMessageAt: storeThreads.lastMessageAt,
      lastPreview: storeThreads.lastPreview,
      unread: storeThreads.adminUnread,
    })
    .from(storeThreads)
    .innerJoin(users, eq(users.id, storeThreads.userId))
    .where(eq(storeThreads.shopId, shopId))
    .orderBy(desc(storeThreads.lastMessageAt))
    .limit(200);
}

/** Xodim yozishmani ochadi (umumiy yoki buyurtma): xaridor xabarlari o'qilgan bo'ladi. */
export async function getThreadForAdmin(db: Database, shopId: string, actorId: string, userId: string, after = 0, orderId: string | null = null): Promise<AdminStoreChat> {
  const customer = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true } });
  if (!customer) throw notFound("Yozishma topilmadi.");
  const viewer: Viewer = { side: "admin", id: actorId };

  if (orderId) {
    const row = await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId) });
    if (!row || row.userId !== userId || row.shopId !== shopId) throw notFound("Buyurtma topilmadi.");
    const messages = await readMessages(db, shopId, userId, after, orderId, viewer);
    const readTo = lastIdOf(messages, row.adminReadId);
    if (row.adminUnread > 0 || readTo > row.adminReadId) await db.update(storeOrders).set({ adminUnread: 0, adminReadId: readTo }).where(eq(storeOrders.id, orderId));
    const order = await orderSnapshot(db, orderId);
    // Buyurtmada — buyurtmadagi ism-familya (hisob nomi qisqa yoki taxallus bo'lishi mumkin).
    const thread = { userId, name: row.name.trim() || customer.name, lastMessageAt: row.createdAt, lastPreview: "", unread: row.adminUnread };
    return { thread, messages, order, readId: row.userReadId, assigneeId: row.assigneeId, resolved: row.resolved };
  }

  const thread = await db.query.storeThreads.findFirst({ where: threadOf(shopId, userId) });
  const messages = await readMessages(db, shopId, userId, after, null, viewer);
  if (thread) {
    const readTo = lastIdOf(messages, thread.adminReadId);
    if (thread.adminUnread > 0 || readTo > thread.adminReadId) await db.update(storeThreads).set({ adminUnread: 0, adminReadId: readTo }).where(threadOf(shopId, userId));
  }
  return {
    thread: {
      userId,
      name: customer.name,
      lastMessageAt: thread?.lastMessageAt ?? new Date(0).toISOString(),
      lastPreview: thread?.lastPreview ?? "",
      unread: 0,
    },
    messages,
    order: null,
    readId: thread?.userReadId ?? 0,
    assigneeId: thread?.assigneeId ?? null,
    resolved: thread?.resolved ?? false,
  };
}

/** Belgilar uchun: yangi buyurtmalar, o'qilmagan xabarlar va tekshirilmagan cheklar. */
export async function storeAttention(db: Database, shopId: string, actorId: string | null = null): Promise<StoreAttention> {
  // Xodimning o'zi xaridor sifatida yozgan xabarlari unga «yangi xabar» bo'lib ko'rinmaydi.
  const [thread] = await db
    .select({ total: sql<number>`coalesce(sum(${storeThreads.adminUnread}), 0)` })
    .from(storeThreads)
    .where(actorId ? and(eq(storeThreads.shopId, shopId), ne(storeThreads.userId, actorId)) : eq(storeThreads.shopId, shopId));
  const [orders] = await db
    .select({
      unread: sql<number>`coalesce(sum(case when ${actorId ? sql`${storeOrders.userId} <> ${actorId}` : sql`1 = 1`} then ${storeOrders.adminUnread} else 0 end), 0)`,
      fresh: sql<number>`coalesce(sum(case when ${storeOrders.status} = 'new' then 1 else 0 end), 0)`,
    })
    .from(storeOrders)
    .where(eq(storeOrders.shopId, shopId));
  const [receipts] = await db
    .select({ n: sql<number>`count(*)` })
    .from(storeMessages)
    .where(and(eq(storeMessages.shopId, shopId), eq(storeMessages.receiptStatus, "pending")));
  const chats = Number(thread?.total ?? 0) + Number(orders?.unread ?? 0);
  const result = { orders: Number(orders?.fresh ?? 0), chats, receipts: Number(receipts?.n ?? 0) };
  return { ...result, total: result.orders + result.chats };
}

/** Eski hisob (umumiy o'qilmaganlar): eski mijozlar uchun. */
export async function adminUnreadTotal(db: Database, shopId: string): Promise<number> {
  return (await storeAttention(db, shopId)).chats;
}

export async function sendAdminMessage(db: Database, shopId: string, adminId: string, userId: string, body: string, orderId: string | null = null): Promise<StoreMessage> {
  if (orderId) {
    const order = await orderSnapshot(db, orderId);
    if (!order || order.userId !== userId || order.shopId !== shopId) throw notFound("Buyurtma topilmadi.");
  } else {
    await existingThread(db, shopId, userId);
  }
  limitSend(adminId);
  return insertMessage(db, { shopId, userId, sender: "admin", senderId: adminId, kind: "text", body, orderId });
}

/**
 * Xodimlar uchun umumiy quti: umumiy savollar va xabari bor buyurtmalar bitta ro'yxatda.
 * Filtrlar: yangi (o'qilmagan), to'lov tekshiruvi (chek kutmoqda), mening (menga biriktirilgan), ochiq, hal qilingan.
 */
export async function listAdminInbox(db: Database, shopId: string, actorId: string, filter: AdminInboxFilter = "open"): Promise<AdminInbox> {
  const threads = await db
    .select({
      userId: storeThreads.userId,
      name: users.name,
      lastAt: storeThreads.lastMessageAt,
      preview: storeThreads.lastPreview,
      unread: storeThreads.adminUnread,
      assigneeId: storeThreads.assigneeId,
      resolved: storeThreads.resolved,
    })
    .from(storeThreads)
    .innerJoin(users, eq(users.id, storeThreads.userId))
    .where(eq(storeThreads.shopId, shopId))
    .orderBy(desc(storeThreads.lastMessageAt))
    .limit(300);
  const orderRows = await db
    .select({
      id: storeOrders.id,
      userId: storeOrders.userId,
      name: storeOrders.name,
      // Ikki jadvalda ham `name` bor: D1 takroriy ustun nomini rad etadi, shuning uchun alohida nom.
      account: sql<string>`${users.name}`.as("account_name"),
      status: storeOrders.status,
      total: storeOrders.total,
      createdAt: storeOrders.createdAt,
      unread: storeOrders.adminUnread,
      assigneeId: storeOrders.assigneeId,
      resolved: storeOrders.resolved,
    })
    .from(storeOrders)
    .innerJoin(users, eq(users.id, storeOrders.userId))
    .where(eq(storeOrders.shopId, shopId))
    .orderBy(desc(storeOrders.createdAt))
    .limit(300);

  const lastByOrder = await lastOrderMessages(db, orderRows.map((o) => o.id));
  const userIds = threads.map((t) => t.userId);
  const lastByUser = await lastGeneralMessages(db, shopId, userIds);
  const orderIds = orderRows.map((o) => o.id);
  const pending = orderIds.length
    ? new Set((await db.select({ orderId: storeMessages.orderId }).from(storeMessages).where(and(inArray(storeMessages.orderId, orderIds), eq(storeMessages.receiptStatus, "pending")))).map((r) => r.orderId!))
    : new Set<string>();
  // AI'dan o'tgan va kitob haqidagi savollar (umumiy yozishmalarda).
  const flagged = userIds.length
    ? await db
        .select({ userId: storeMessages.userId, meta: storeMessages.meta, bookTitle: storeMessages.bookTitle })
        .from(storeMessages)
        .where(and(eq(storeMessages.shopId, shopId), inArray(storeMessages.userId, userIds), isNull(storeMessages.orderId), sql`(${storeMessages.meta} like '%"via":"ai"%' or ${storeMessages.bookTitle} is not null)`))
        .orderBy(asc(storeMessages.id))
    : [];
  const fromAi = new Set(flagged.filter((r) => readMeta(r.meta).via === "ai").map((r) => r.userId));
  const bookOf = new Map(flagged.filter((r) => r.bookTitle).map((r) => [r.userId, r.bookTitle!]));

  const staff = await staffNames(db, shopId);
  const waitingOf = (lastBy: AdminConversation["lastBy"], resolved: boolean) => !resolved && (lastBy === "buyer" || lastBy === "auto");
  const all: AdminConversation[] = [
    ...threads.map((t) => ({
      key: `general:${t.userId}` as ConversationKey,
      kind: "general" as const,
      userId: t.userId,
      name: t.name,
      orderId: null,
      orderStatus: null,
      orderTotal: null,
      bookTitle: bookOf.get(t.userId) ?? null,
      preview: t.preview,
      lastAt: t.lastAt,
      unread: t.unread,
      assigneeId: t.assigneeId,
      assigneeName: t.assigneeId ? staff.get(t.assigneeId) ?? null : null,
      resolved: t.resolved,
      receiptPending: false,
      fromAi: fromAi.has(t.userId),
      lastBy: lastByOf(lastByUser.get(t.userId)),
      waiting: waitingOf(lastByOf(lastByUser.get(t.userId)), t.resolved),
      self: t.userId === actorId,
    })),
    ...orderRows.map((o) => {
      const last = lastByOrder.get(o.id);
      // Yetkazilgan yoki bekor qilingan buyurtma — hal qilingan hisoblanadi (yangi xabar kelmasa).
      const resolved = o.resolved || ((o.status === "delivered" || o.status === "cancelled") && o.unread === 0);
      // Holat o'zgarishi ham xodimning harakati: buyurtma ustida ish ketyapti, javob kutilmaydi.
      const lastBy = lastByOf(last);
      return {
        key: `order:${o.id}` as ConversationKey,
        kind: "order" as const,
        userId: o.userId,
        name: o.name.trim() || o.account,
        orderId: o.id,
        orderStatus: o.status,
        orderTotal: o.total,
        bookTitle: null,
        preview: last ? preview(last.kind, last.body) : "",
        lastAt: last?.createdAt ?? o.createdAt,
        unread: o.unread,
        assigneeId: o.assigneeId,
        assigneeName: o.assigneeId ? staff.get(o.assigneeId) ?? null : null,
        resolved,
        receiptPending: pending.has(o.id),
        fromAi: false,
        lastBy,
        waiting: waitingOf(lastBy, resolved) || (!resolved && pending.has(o.id)),
        self: o.userId === actorId,
      };
    }),
  ];
  all.sort((a, b) => b.lastAt.localeCompare(a.lastAt));

  const matches: Record<AdminInboxFilter, (c: AdminConversation) => boolean> = {
    // O'zining xaridor yozishmasi «Yangi»da ko'rinmaydi: u xodimga kelgan xabar emas.
    new: (c) => c.unread > 0 && !c.self,
    payment: (c) => c.receiptPending,
    mine: (c) => c.assigneeId === actorId && !c.resolved,
    open: (c) => !c.resolved,
    resolved: (c) => c.resolved,
  };
  const counts = Object.fromEntries(ADMIN_INBOX_FILTERS.map((f) => [f, all.filter(matches[f]).length])) as AdminInbox["counts"];
  return { items: all.filter(matches[filter]).slice(0, 200), counts };
}

async function staffNames(db: Database, shopId: string): Promise<Map<string, string>> {
  const ids = await staffIds(db, shopId, "chat");
  if (!ids.length) return new Map();
  const rows = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Biriktirish va «hal qilingan» belgisi. Biriktiriladigan kishi chat huquqi bor xodim bo'lishi kerak. */
export async function patchConversation(db: Database, shopId: string, input: ConversationPatch): Promise<{ assigneeId: string | null; resolved: boolean }> {
  if (input.assigneeId) {
    const staff = await staffIds(db, shopId, "chat");
    if (!staff.includes(input.assigneeId)) throw badRequest("Faqat do‘kon xodimiga biriktirish mumkin.");
  }
  const set = {
    ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
    ...(input.resolved !== undefined ? { resolved: input.resolved } : {}),
  };
  if (input.orderId) {
    const order = await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, input.orderId) });
    if (!order || order.userId !== input.userId || order.shopId !== shopId) throw notFound("Buyurtma topilmadi.");
    if (Object.keys(set).length) await db.update(storeOrders).set(set).where(eq(storeOrders.id, input.orderId));
    const fresh = await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, input.orderId), columns: { assigneeId: true, resolved: true } });
    return { assigneeId: fresh!.assigneeId, resolved: fresh!.resolved };
  }
  await existingThread(db, shopId, input.userId);
  if (Object.keys(set).length) await db.update(storeThreads).set(set).where(threadOf(shopId, input.userId));
  const fresh = await existingThread(db, shopId, input.userId);
  return { assigneeId: fresh.assigneeId, resolved: fresh.resolved };
}
