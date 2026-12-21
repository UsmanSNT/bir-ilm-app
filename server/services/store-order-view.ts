/** Buyurtma ko'rinishi: bazadagi qatorlardan API javobi (store va store-chat ishlatadi). */
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { DELIVERY_LABELS, formatPrice, storeToday, type StoreOrder } from "@/shared/contract";

const { shops, storeMessages, storeOrderItems } = schema;
export type OrderRow = typeof schema.storeOrders.$inferSelect;
type ItemRow = typeof storeOrderItems.$inferSelect;

/** Amaldagi chegirma narxi: narxdan kichik va muddati o'tmagan bo'lsa; aks holda 0. */
export function activeSalePrice(book: { price: number; salePrice: number; saleUntil: string | null }, today = storeToday()): number {
  if (book.salePrice <= 0 || book.salePrice >= book.price) return 0;
  if (book.saleUntil && book.saleUntil < today) return 0;
  return book.salePrice;
}

export function toOrders(rows: OrderRow[], items: ItemRow[], pendingReceipts: Set<string> = new Set(), shopNames: Map<string, string> = new Map()): StoreOrder[] {
  return rows.map((row) => ({
    id: row.id,
    shopId: row.shopId,
    shopName: shopNames.get(row.shopId) ?? "",
    userId: row.userId,
    name: row.name,
    phone: row.phone,
    telegram: row.telegram,
    address: row.address,
    note: row.note,
    payment: row.payment,
    status: row.status,
    delivery: row.delivery,
    deliveryFee: row.deliveryFee,
    total: row.total,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    adminUnread: row.adminUnread,
    userUnread: row.userUnread,
    receiptPending: pendingReceipts.has(row.id),
    lines: items
      .filter((item) => item.orderId === row.id)
      .map(({ bookId, title, qty, price }) => ({ bookId, title, qty, price })),
  }));
}

export async function withItems(db: Database, rows: OrderRow[]): Promise<StoreOrder[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const items = await db
    .select()
    .from(storeOrderItems)
    .where(inArray(storeOrderItems.orderId, ids))
    .orderBy(storeOrderItems.id);
  const pending = await db
    .select({ orderId: storeMessages.orderId })
    .from(storeMessages)
    .where(and(inArray(storeMessages.orderId, ids), eq(storeMessages.receiptStatus, "pending")));
  const shopIds = [...new Set(rows.map((row) => row.shopId))];
  const names = await db.select({ id: shops.id, name: shops.name }).from(shops).where(inArray(shops.id, shopIds));
  return toOrders(rows, items, new Set(pending.map((row) => row.orderId!)), new Map(names.map((n) => [n.id, n.name])));
}

/** Buyurtma matni uchun kerakli maydonlar (yaratilayotgan buyurtma ham, bazadagisi ham). */
export type OrderTextSource = Pick<StoreOrder, "id" | "name" | "phone" | "telegram" | "delivery" | "address" | "note" | "deliveryFee" | "total"> & {
  lines: { title: string; qty: number; price: number }[];
};

/**
 * Buyurtmaning o'qilishi oson matni: kimdan, nima, nechta, qanchadan, jami, manzil.
 * Chatdagi buyurtma xabari (eski mijozlar va ro'yxatdagi ko'rinish uchun) va xodimlarga Telegram/email xabari shu matndan.
 * Birinchi qator — qisqa xulosa (yozishmalar ro'yxatida ko'rinadi).
 */
export function orderDetailsText(order: OrderTextSource): string {
  const count = order.lines.reduce((sum, line) => sum + line.qty, 0);
  const itemsTotal = order.lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  const pickup = order.delivery === "pickup";
  return [
    `Yangi buyurtma: ${count} ta kitob · ${formatPrice(order.total)}`,
    `№ ${order.id}`,
    "",
    `Kimdan: ${order.name}`,
    `Telefon: ${order.phone}`,
    ...(order.telegram ? [`Telegram: @${order.telegram}`] : []),
    "",
    "Kitoblar:",
    ...order.lines.map((line, i) => `${i + 1}. ${line.title} — ${line.qty} ta × ${formatPrice(line.price)} = ${formatPrice(line.price * line.qty)}`),
    "",
    `Kitoblar narxi: ${formatPrice(itemsTotal)}`,
    `Yetkazish: ${pickup ? DELIVERY_LABELS.pickup : order.deliveryFee ? `${formatPrice(order.deliveryFee)} (${DELIVERY_LABELS.post})` : `bepul (${DELIVERY_LABELS.post})`}`,
    `Jami: ${formatPrice(order.total)}`,
    "",
    `${pickup ? "Olib ketish joyi" : "Manzil"}: ${order.address}`,
    ...(order.note ? [`Izoh: ${order.note}`] : []),
  ].join("\n");
}
