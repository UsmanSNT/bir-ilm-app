/**
 * Do'kon xodimlariga xabar: yangi buyurtma. Xodim Telegram bilan kirgan bo'lsa — bot orqali, emaili bo'lsa —
 * email orqali (sozlangan kanallar bo'yicha; sozlanmagani jim o'tkazib yuboriladi). Ilova ichida esa
 * faqat do'kon ichidagi nishonlar ishlaydi (Bir Ilm sarlavhasiga chiqmaydi).
 *
 * Qabul qiluvchilar — buyurtmalarni ko'ra oladigan do'kon xodimlari (Bir Ilm rolidan mustaqil). Do'konda hali
 * xodim yo'q bo'lsa (boshlang'ich holat) — Bir Ilm adminlari, chunki ular birinchi kirishda do'kon egasi bo'ladi.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { formatPrice, MAIN_SHOP_ID, type StoreOrder } from "@/shared/contract";
import { canSendEmail, canSendTelegram, sendEmail, sendTelegram } from "./notify";
import { orderDetailsText } from "./store-order-view";
import { staffIds } from "./store-staff";

const { users, authAccounts } = schema;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Yangi buyurtma xabari: sarlavhada xaridorning ismi (raqam emas), keyin kimdan / nima / nechta / qanchadan / jami / manzil. */
export function orderAlertText(order: StoreOrder): string {
  return `🛒 ${order.name}\n${orderDetailsText(order)}`;
}

/** Xaridor to'lovdan oldin bekor qildi: xodim rekvizit yubormasin, kitoblar omborga qaytgan. */
export function cancelAlertText(order: StoreOrder, reason = ""): string {
  const count = order.lines.reduce((sum, line) => sum + line.qty, 0);
  return [
    `❌ ${order.name} buyurtmani bekor qildi`,
    `№ ${order.id} · ${count} ta kitob · ${formatPrice(order.total)}`,
    ...(reason ? [`Sabab: ${reason}`] : []),
    "Kitoblar omborga qaytarildi.",
  ].join("\n");
}

/** Buyurtma do'konining xodimlari. Asosiy do'konda hali xodim yo'q bo'lsa — Bir Ilm adminlari (boshlang'ich holat). */
async function orderRecipients(db: Database, shopId: string): Promise<string[]> {
  const staff = await staffIds(db, shopId, "orders");
  if (staff.length || shopId !== MAIN_SHOP_ID) return staff;
  return siteAdminIds(db);
}

/** Buyurtma xodimlariga yuboradi. Xato bo'lsa buyurtmaga ta'sir qilmaydi; nechta kanalga ketgani qaytadi. */
export function alertAdminsOfOrder(db: Database, order: StoreOrder): Promise<number> {
  return alertOrderStaff(db, order.shopId, orderAlertText(order), `${order.shopName || "Bir Ilm"}: ${order.name} — yangi buyurtma ${order.id}`);
}

export function alertAdminsOfCancel(db: Database, order: StoreOrder, reason = ""): Promise<number> {
  return alertOrderStaff(db, order.shopId, cancelAlertText(order, reason), `${order.shopName || "Bir Ilm"}: ${order.name} buyurtmani bekor qildi (${order.id})`);
}

async function alertOrderStaff(db: Database, shopId: string, text: string, subject: string): Promise<number> {
  if (!canSendEmail() && !canSendTelegram()) return 0;
  return notifyUsers(db, await orderRecipients(db, shopId), text, subject);
}

/** Bir Ilm adminlarining (faol hisoblar) id lari. */
export async function siteAdminIds(db: Database): Promise<string[]> {
  const rows = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), eq(users.status, "active")));
  return rows.map((row) => row.id);
}

/** Foydalanuvchilarga Telegram va email orqali yuboradi; nechta kanalga yetgani qaytadi. */
export async function notifyUsers(db: Database, recipients: string[], text: string, subject: string): Promise<number> {
  if (!recipients.length) return 0;
  const accounts = await db
    .select({ provider: authAccounts.provider, subject: authAccounts.subject, email: authAccounts.email })
    .from(authAccounts)
    .where(inArray(authAccounts.userId, recipients));

  const html = `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`;
  const telegramIds = new Set(accounts.filter((a) => a.provider === "telegram").map((a) => a.subject));
  const emails = new Set(accounts.map((a) => a.email).filter((e): e is string => Boolean(e)));
  const results = await Promise.all([
    ...[...telegramIds].map((chat) => sendTelegram(chat, text)),
    ...[...emails].map((to) => sendEmail(to, subject, text, html)),
  ]);
  return results.filter(Boolean).length;
}
