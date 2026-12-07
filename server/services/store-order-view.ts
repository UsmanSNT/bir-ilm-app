/** Buyurtma ko'rinishi: bazadagi qatorlardan API javobi (store va store-chat ishlatadi). */
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { storeToday, type StoreOrder } from "@/shared/contract";

const { storeMessages, storeOrderItems } = schema;
export type OrderRow = typeof schema.storeOrders.$inferSelect;
type ItemRow = typeof storeOrderItems.$inferSelect;

/** Amaldagi chegirma narxi: narxdan kichik va muddati o'tmagan bo'lsa; aks holda 0. */
export function activeSalePrice(book: { price: number; salePrice: number; saleUntil: string | null }, today = storeToday()): number {
  if (book.salePrice <= 0 || book.salePrice >= book.price) return 0;
  if (book.saleUntil && book.saleUntil < today) return 0;
  return book.salePrice;
}

export function toOrders(rows: OrderRow[], items: ItemRow[], pendingReceipts: Set<string> = new Set()): StoreOrder[] {
  return rows.map((row) => ({
    id: row.id,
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
  return toOrders(rows, items, new Set(pending.map((row) => row.orderId!)));
}
