/**
 * Do'kon chatining jonli yangilanishi. HTTP ilova va WebSocket serveri alohida jarayonlar, shuning uchun
 * o'zgarishlar bazadan kuzatiladi: kimdir kuzatayotgan paytdagina, qisqa oraliqda yengil so'rov bilan.
 *
 *   • Yangi xabarlar — store_messages.id o'sishi (kimning yozishmasi ekani bilan).
 *   • O'qildi belgisi, holat, biriktirish, «hal qilingan» — yozishma/buyurtma qatorining imzosi.
 *
 * Xaridorga faqat o'z yozishmalari haqida, xodimga (chat huquqi bilan) barchasi haqida belgi ketadi.
 * Belgida matn yo'q — faqat id lar; ma'lumotni mijoz HTTP orqali (huquq tekshiruvi bilan) oladi.
 */
import { WebSocket } from "ws";
import { gt, gte, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { userIdForToken } from "@/server/auth/sessions";
import { isSignedIn } from "@/server/services/accounts";
import { staffIds, storeRoleOf } from "@/server/services/store-staff";
import { storeCan, type StoreLiveClientMessage, type StoreLiveServerMessage } from "@/shared/contract";

const { storeMessages, storeOrders, storeThreads } = schema;

const TICK_MS = Number(process.env.STORE_LIVE_TICK_MS ?? 1500);
/** Imzo uchun buyurtmalar oynasi: eski yopilgan buyurtmalar har tekshiruvda o'qilmaydi. */
const ORDER_WINDOW_DAYS = 120;

type Watcher = { userId: string; staff: boolean };

const watchers = new Map<WebSocket, Watcher>();
let timer: ReturnType<typeof setInterval> | null = null;
let ticking = false;
let lastMessageId = -1;
let signatures = new Map<string, string>();

function send(ws: WebSocket, msg: StoreLiveServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

export const isStoreLiveMessage = (msg: { type?: unknown }): msg is StoreLiveClientMessage =>
  typeof msg?.type === "string" && msg.type.startsWith("st:");

export async function handleStoreLiveMessage(db: Database, ws: WebSocket, msg: StoreLiveClientMessage): Promise<void> {
  if (msg.type === "st:unwatch") {
    dropStoreWatcher(ws);
    return;
  }
  const userId = await userIdForToken(db, msg.token);
  if (!(await isSignedIn(db, userId))) {
    send(ws, { type: "st:denied", message: "Do‘kon chati uchun hisobingizga kiring." });
    return;
  }
  const staff = storeCan(await storeRoleOf(db, userId), "chat");
  watchers.set(ws, { userId, staff });
  send(ws, { type: "st:ready", staff });
  if (!timer) await start(db);
}

export function dropStoreWatcher(ws: WebSocket): void {
  watchers.delete(ws);
  if (!watchers.size && timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** Testlar uchun: kuzatuvchilar va holatni tozalaydi. */
export function resetStoreLive(): void {
  watchers.clear();
  if (timer) clearInterval(timer);
  timer = null;
  lastMessageId = -1;
  signatures = new Map();
}

async function start(db: Database) {
  // Boshlang'ich holat: shu paytdan keyingi o'zgarishlargina belgilanadi.
  lastMessageId = await maxMessageId(db);
  signatures = await readSignatures(db);
  timer = setInterval(() => {
    if (ticking) return;
    ticking = true;
    tick(db)
      .catch((error) => console.error("[ws] do'kon kuzatuvi xatosi", error))
      .finally(() => { ticking = false; });
  }, TICK_MS);
  timer.unref?.();
}

async function maxMessageId(db: Database): Promise<number> {
  const [row] = await db.select({ id: sql<number>`coalesce(max(${storeMessages.id}), 0)` }).from(storeMessages);
  return Number(row?.id ?? 0);
}

/** Har xaridor uchun bitta satr: umumiy yozishma va buyurtmalarining holati (o'qildi, holat, biriktirish). */
async function readSignatures(db: Database): Promise<Map<string, string>> {
  const since = new Date(Date.now() - ORDER_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const threads = await db
    .select({ userId: storeThreads.userId, a: storeThreads.adminReadId, u: storeThreads.userReadId, s: storeThreads.assigneeId, r: storeThreads.resolved })
    .from(storeThreads);
  const orders = await db
    .select({ userId: storeOrders.userId, id: storeOrders.id, st: storeOrders.status, a: storeOrders.adminReadId, u: storeOrders.userReadId, s: storeOrders.assigneeId, r: storeOrders.resolved })
    .from(storeOrders)
    .where(gte(storeOrders.createdAt, since));
  const parts = new Map<string, string[]>();
  const add = (userId: string, part: string) => {
    const list = parts.get(userId);
    if (list) list.push(part);
    else parts.set(userId, [part]);
  };
  for (const t of threads) add(t.userId, `g:${t.a}:${t.u}:${t.s ?? ""}:${t.r ? 1 : 0}`);
  for (const o of orders) add(o.userId, `${o.id}:${o.st}:${o.a}:${o.u}:${o.s ?? ""}:${o.r ? 1 : 0}`);
  return new Map([...parts].map(([userId, list]) => [userId, list.sort().join("|")]));
}

async function tick(db: Database) {
  if (!watchers.size) return;
  const changedUsers = new Set<string>();
  const changedOrders = new Set<string>();

  const fresh = await db
    .select({ id: storeMessages.id, userId: storeMessages.userId, orderId: storeMessages.orderId })
    .from(storeMessages)
    .where(gt(storeMessages.id, lastMessageId))
    .orderBy(storeMessages.id)
    .limit(500);
  for (const m of fresh) {
    changedUsers.add(m.userId);
    if (m.orderId) changedOrders.add(m.orderId);
    lastMessageId = Math.max(lastMessageId, m.id);
  }

  const next = await readSignatures(db);
  for (const [userId, sig] of next) if (signatures.get(userId) !== sig) changedUsers.add(userId);
  for (const userId of signatures.keys()) if (!next.has(userId)) changedUsers.add(userId);
  signatures = next;
  if (!changedUsers.size) return;

  // Xodim huquqi har o'zgarishda qayta tekshiriladi: chiqarilgan xodim boshqalarning belgilarini olmaydi.
  const staffNow = [...watchers.values()].some((w) => w.staff) ? new Set(await staffIds(db, "chat")) : new Set<string>();
  const users = [...changedUsers];
  const orders = [...changedOrders];
  for (const [ws, watcher] of watchers) {
    if (watcher.staff && !staffNow.has(watcher.userId)) watcher.staff = false;
    if (watcher.staff) send(ws, { type: "st:changed", userIds: users, orderIds: orders });
    else if (changedUsers.has(watcher.userId)) send(ws, { type: "st:changed", userIds: [watcher.userId], orderIds: [] });
  }
}
