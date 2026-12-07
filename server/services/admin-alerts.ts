/**
 * Do'kon xodimlariga xabar: yangi buyurtma. Xodim Telegram bilan kirgan bo'lsa — bot orqali, emaili bo'lsa —
 * email orqali (sozlangan kanallar bo'yicha; sozlanmagani jim o'tkazib yuboriladi). Ilova ichida esa
 * faqat do'kon ichidagi nishonlar ishlaydi (Bir Ilm sarlavhasiga chiqmaydi).
 *
 * Qabul qiluvchilar — buyurtmalarni ko'ra oladigan do'kon xodimlari (Bir Ilm rolidan mustaqil). Do'konda hali
 * xodim yo'q bo'lsa (boshlang'ich holat) — Bir Ilm adminlari, chunki ular birinchi kirishda do'kon egasi bo'ladi.
 */
import { eq, inArray } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { DELIVERY_LABELS, formatPrice, PAYMENT_LABELS, type StoreOrder } from "@/shared/contract";
import { canSendEmail, canSendTelegram, sendEmail, sendTelegram } from "./notify";
import { staffIds } from "./store-staff";

const { users, authAccounts } = schema;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function orderAlertText(order: StoreOrder): string {
  const lines = order.lines.map((l) => `• ${l.title} ×${l.qty}`).join("\n");
  const contact = [order.phone, order.telegram ? `@${order.telegram}` : ""].filter(Boolean).join(" · ");
  const where = order.delivery === "pickup" ? `${DELIVERY_LABELS.pickup}: ${order.address}` : order.address;
  return `🛒 Yangi buyurtma № ${order.id}\n${order.name} — ${contact}\n${where}\n\n${lines}\n\nJami: ${formatPrice(order.total)} · ${PAYMENT_LABELS[order.payment]}`;
}

async function orderRecipients(db: Database): Promise<string[]> {
  const staff = await staffIds(db, "orders");
  if (staff.length) return staff;
  const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
  return admins.map((a) => a.id);
}

/** Buyurtma xodimlariga yuboradi. Xato bo'lsa buyurtmaga ta'sir qilmaydi; nechta kanalga ketgani qaytadi. */
export async function alertAdminsOfOrder(db: Database, order: StoreOrder): Promise<number> {
  if (!canSendEmail() && !canSendTelegram()) return 0;
  const recipients = await orderRecipients(db);
  if (!recipients.length) return 0;
  const accounts = await db
    .select({ provider: authAccounts.provider, subject: authAccounts.subject, email: authAccounts.email })
    .from(authAccounts)
    .where(inArray(authAccounts.userId, recipients));

  const text = orderAlertText(order);
  const html = `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`;
  const telegramIds = new Set(accounts.filter((a) => a.provider === "telegram").map((a) => a.subject));
  const emails = new Set(accounts.map((a) => a.email).filter((e): e is string => Boolean(e)));
  const results = await Promise.all([
    ...[...telegramIds].map((chat) => sendTelegram(chat, text)),
    ...[...emails].map((to) => sendEmail(to, `Bir Ilm: yangi buyurtma ${order.id}`, text, html)),
  ]);
  return results.filter(Boolean).length;
}
