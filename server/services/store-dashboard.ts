/** Do'kon boshqaruv paneli: davr bo'yicha buyurtmalar, tushum, diqqat talab qiladigan ishlar va ko'p sotilganlar. */
import { and, desc, eq, gte, inArray, isNotNull, lte, ne, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import type { DashboardPeriod, StoreDashboard } from "@/shared/contract";

const { books, storeMessages, storeOrderItems, storeOrders, storeThreads } = schema;
const DAY = 24 * 60 * 60 * 1000;
const PERIOD_DAYS: Record<DashboardPeriod, number> = { today: 1, week: 7, month: 30 };

export async function storeDashboard(db: Database, shopId: string, period: DashboardPeriod, now = new Date()): Promise<StoreDashboard> {
  const since = new Date(now.getTime() - PERIOD_DAYS[period] * DAY).toISOString();
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const inPeriod = and(eq(storeOrders.shopId, shopId), gte(storeOrders.createdAt, since), ne(storeOrders.status, "cancelled"));

  const [orders] = await db
    .select({ count: sql<number>`count(*)`, revenue: sql<number>`coalesce(sum(${storeOrders.total}), 0)` })
    .from(storeOrders)
    .where(inPeriod);
  const [receipts] = await db.select({ n: sql<number>`count(*)` }).from(storeMessages).where(and(eq(storeMessages.shopId, shopId), eq(storeMessages.receiptStatus, "pending")));

  // Javobsiz: xaridor yozgan, xodim hali o'qimagan yozishmalar. 1 soatdan beri — oxirgi xabari bir soatdan eski.
  const waitingThreads = await db
    .select({ lastAt: storeThreads.lastMessageAt })
    .from(storeThreads)
    .where(and(eq(storeThreads.shopId, shopId), sql`${storeThreads.adminUnread} > 0`));
  const waitingOrders = await db
    .select({ lastAt: sql<string>`(select max(created_at) from store_messages m where m.order_id = ${storeOrders.id})` })
    .from(storeOrders)
    .where(and(eq(storeOrders.shopId, shopId), sql`${storeOrders.adminUnread} > 0`));
  const waiting = [...waitingThreads, ...waitingOrders];

  const [low] = await db
    .select({ n: sql<number>`count(*)` })
    .from(books)
    .where(and(eq(books.kind, "store"), eq(books.shopId, shopId), isNotNull(books.stock), lte(books.stock, 2), sql`${books.price} > 0`));

  const top = await db
    .select({
      bookId: storeOrderItems.bookId,
      title: storeOrderItems.title,
      qty: sql<number>`sum(${storeOrderItems.qty})`,
      revenue: sql<number>`sum(${storeOrderItems.qty} * ${storeOrderItems.price})`,
    })
    .from(storeOrderItems)
    .innerJoin(storeOrders, eq(storeOrders.id, storeOrderItems.orderId))
    .where(inPeriod)
    .groupBy(storeOrderItems.bookId)
    .orderBy(desc(sql`sum(${storeOrderItems.qty})`))
    .limit(5);
  const covers = top.length
    ? await db
        .select({ id: books.id, color: books.color, coverFile: books.coverFile, updatedAt: books.updatedAt })
        .from(books)
        .where(inArray(books.id, top.map((t) => t.bookId)))
    : [];
  const byId = new Map(covers.map((c) => [c.id, c]));

  return {
    period,
    newOrders: Number(orders?.count ?? 0),
    revenue: Number(orders?.revenue ?? 0),
    receiptsPending: Number(receipts?.n ?? 0),
    unanswered: waiting.length,
    waitingHour: waiting.filter((w) => w.lastAt && w.lastAt < hourAgo).length,
    lowStock: Number(low?.n ?? 0),
    topBooks: top.map((t) => {
      const book = byId.get(t.bookId);
      return {
        bookId: t.bookId,
        title: t.title,
        qty: Number(t.qty),
        revenue: Number(t.revenue),
        color: book?.color ?? "#1e2f6e",
        coverUrl: book?.coverFile ? `/media/books/${t.bookId}/${book.coverFile}?v=${encodeURIComponent(book.updatedAt)}` : null,
      };
    }),
  };
}
