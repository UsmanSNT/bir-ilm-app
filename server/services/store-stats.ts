/**
 * Savdo statistikasi. Do'kon xodimiga: har kitob bo'yicha sotilgan, qolgan, so'ralgan va saqlangan.
 * Bir Ilm adminiga: barcha do'konlar kesimida va «Admin boshqaruvi» bo'limlaridagi sonlar.
 * Kun va oylar Koreya vaqti bo'yicha; bekor qilingan buyurtmalar sanalmaydi.
 */
import { and, eq, sql, type SQL } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { listAdminShops } from "./shops";
import type { AdminOverview, MarketShopRow, SalesPoint, SalesTotals, ShopBookStat, ShopStats, StatsPeriod } from "@/shared/contract";

const { books } = schema;

const DAY_MS = 24 * 60 * 60 * 1000;
const TZ_OFFSET_MS = 9 * 60 * 60 * 1000;
/** «Hammasi» grafigi: eng ko'pi bilan shuncha so'nggi oy. */
const MAX_MONTHS = 36;

const localIso = (ms: number) => new Date(ms + TZ_OFFSET_MS).toISOString();
/** Koreya vaqti bilan `back` oy oldingi oyning boshi (UTC ms). */
function monthStart(ms: number, back: number): number {
  const local = new Date(ms + TZ_OFFSET_MS);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - back, 1) - TZ_OFFSET_MS;
}

type Range = { from: string; to: string };
type Window = { current: Range; previous: Range | null; keys: string[]; monthly: boolean };

/** Davr chegaralari. Oldingi davr hozirgisining o'tgan qismi bilan teng uzunlikda. */
function windowOf(period: StatsPeriod, now: Date, firstOrderAt: string | null): Window {
  const end = now.getTime() + 1;
  const to = new Date(end).toISOString();
  if (period === "week" || period === "month") {
    const days = period === "week" ? 7 : 30;
    const start = Math.floor((now.getTime() + TZ_OFFSET_MS) / DAY_MS) * DAY_MS - TZ_OFFSET_MS - (days - 1) * DAY_MS;
    const shift = days * DAY_MS;
    return {
      current: { from: new Date(start).toISOString(), to },
      previous: { from: new Date(start - shift).toISOString(), to: new Date(end - shift).toISOString() },
      keys: Array.from({ length: days }, (_, i) => localIso(start + i * DAY_MS).slice(0, 10)),
      monthly: false,
    };
  }
  let months = 12;
  if (period === "all") {
    const first = localIso(firstOrderAt ? Date.parse(firstOrderAt) : now.getTime());
    const last = localIso(now.getTime());
    const span = (Number(last.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + Number(last.slice(5, 7)) - Number(first.slice(5, 7)) + 1;
    months = Math.min(MAX_MONTHS, Math.max(1, span));
  }
  const start = monthStart(now.getTime(), months - 1);
  const previousStart = monthStart(now.getTime(), 2 * months - 1);
  return {
    current: { from: period === "all" ? "" : new Date(start).toISOString(), to },
    previous: period === "all" ? null : { from: new Date(previousStart).toISOString(), to: new Date(previousStart + (end - start)).toISOString() },
    keys: Array.from({ length: months }, (_, i) => localIso(monthStart(now.getTime(), months - 1 - i)).slice(0, 7)),
    monthly: true,
  };
}

/** Sanaladigan buyurtmalar: davr ichida va bekor qilinmagan; `shopId` — bitta do'kon. */
const counted = (range: Range, shopId?: string): SQL =>
  sql`o.status != 'cancelled' and o.created_at >= ${range.from} and o.created_at < ${range.to}${shopId ? sql` and o.shop_id = ${shopId}` : sql``}`;
/** Bitta buyurtmadagi nusxalar soni. */
const soldSql = sql`coalesce(sum((select sum(i.qty) from store_order_items i where i.order_id = o.id)), 0)`;
const salesColumns = sql`count(*) as orders, ${soldSql} as sold, coalesce(sum(o.total), 0) as revenue, count(distinct o.user_id) as buyers`;

const toTotals = (row?: Partial<Record<keyof SalesTotals, number>>): SalesTotals => ({
  orders: Number(row?.orders ?? 0), sold: Number(row?.sold ?? 0), revenue: Number(row?.revenue ?? 0), buyers: Number(row?.buyers ?? 0),
});

async function sales(db: Database, range: Range, shopId?: string): Promise<SalesTotals> {
  const [row] = await db.all<SalesTotals>(sql`select ${salesColumns} from store_orders o where ${counted(range, shopId)}`);
  return toTotals(row);
}

async function firstOrder(db: Database, shopId: string): Promise<string | null> {
  const [row] = await db.all<{ at: string | null }>(sql`select min(o.created_at) as at from store_orders o where o.shop_id = ${shopId} and o.status != 'cancelled'`);
  return row?.at ?? null;
}

export async function shopStats(db: Database, shopId: string, period: StatsPeriod, now = new Date()): Promise<ShopStats> {
  const span = windowOf(period, now, period === "all" ? await firstOrder(db, shopId) : null);
  const { from, to } = span.current;
  const bucket = sql.raw(`strftime('${span.monthly ? "%Y-%m" : "%Y-%m-%d"}', o.created_at, '+9 hours')`);

  const [totals, previous, buckets, sold, asked, wished, catalog] = await Promise.all([
    sales(db, span.current, shopId),
    span.previous ? sales(db, span.previous, shopId) : null,
    db.all<SalesPoint>(sql`select ${bucket} as key, count(*) as orders, ${soldSql} as sold, coalesce(sum(o.total), 0) as revenue from store_orders o where ${counted(span.current, shopId)} group by 1`),
    db.all<{ bookId: string; title: string; sold: number; revenue: number }>(sql`
      select i.book_id as bookId, max(i.title) as title, sum(i.qty) as sold, sum(i.qty * i.price) as revenue
      from store_order_items i join store_orders o on o.id = i.order_id
      where ${counted(span.current, shopId)} group by i.book_id
    `),
    db.all<{ bookId: string; askers: number; questions: number }>(sql`
      select book_id as bookId, count(distinct user_id) as askers, count(*) as questions from store_messages
      where shop_id = ${shopId} and sender = 'user' and kind = 'text' and book_id is not null and created_at >= ${from} and created_at < ${to}
      group by book_id
    `),
    db.all<{ bookId: string; wishes: number }>(sql`
      select w.book_id as bookId, count(*) as wishes from store_wishlist w join books b on b.id = w.book_id where b.shop_id = ${shopId} group by w.book_id
    `),
    db
      .select({ id: books.id, title: books.title, author: books.author, color: books.color, coverFile: books.coverFile, updatedAt: books.updatedAt, price: books.price, stock: books.stock })
      .from(books)
      .where(and(eq(books.kind, "store"), eq(books.shopId, shopId))),
  ]);

  const soldBy = new Map(sold.map((row) => [row.bookId, row]));
  const askedBy = new Map(asked.map((row) => [row.bookId, row]));
  const wishedBy = new Map(wished.map((row) => [row.bookId, row]));
  const figures = (bookId: string) => ({
    sold: Number(soldBy.get(bookId)?.sold ?? 0),
    revenue: Number(soldBy.get(bookId)?.revenue ?? 0),
    askers: Number(askedBy.get(bookId)?.askers ?? 0),
    questions: Number(askedBy.get(bookId)?.questions ?? 0),
    wishes: Number(wishedBy.get(bookId)?.wishes ?? 0),
  });
  const known = new Set(catalog.map((book) => book.id));
  const rows: ShopBookStat[] = [
    ...catalog.map(({ id, coverFile, updatedAt, ...book }) => ({
      ...book, bookId: id, removed: false, ...figures(id),
      coverUrl: coverFile ? `/media/books/${id}/${coverFile}?v=${encodeURIComponent(updatedAt)}` : null,
    })),
    ...sold.filter((row) => !known.has(row.bookId)).map((row) => ({
      bookId: row.bookId, title: row.title, author: "", color: "#6b687d", coverUrl: null, price: 0, stock: null, removed: true, ...figures(row.bookId),
    })),
  ];
  rows.sort((a, b) => b.sold - a.sold || b.askers - a.askers || b.wishes - a.wishes || a.title.localeCompare(b.title));

  const listed = catalog.filter((book) => book.price > 0);
  const byKey = new Map(buckets.map((row) => [row.key, row]));
  return {
    period,
    totals,
    previous,
    series: span.keys.map((key) => {
      const row = byKey.get(key);
      return { key, orders: Number(row?.orders ?? 0), sold: Number(row?.sold ?? 0), revenue: Number(row?.revenue ?? 0) };
    }),
    catalog: {
      listed: listed.length,
      copies: listed.reduce((sum, book) => sum + (book.stock ?? 0), 0),
      soldOut: listed.filter((book) => book.stock === 0).length,
      hidden: catalog.length - listed.length,
    },
    books: rows,
  };
}

/** Do'konlar kesimida savdo va e'tibor talab qiladigan ishlar (Bir Ilm admini). */
export async function adminOverview(db: Database, period: StatsPeriod, now = new Date()): Promise<AdminOverview> {
  const span = windowOf(period, now, null);
  const [shops, totals, previous, perShop, waiting, appeals, [counts]] = await Promise.all([
    listAdminShops(db),
    sales(db, span.current),
    span.previous ? sales(db, span.previous) : null,
    db.all<SalesTotals & { shopId: string }>(sql`select o.shop_id as shopId, ${salesColumns} from store_orders o where ${counted(span.current)} group by o.shop_id`),
    db.all<{ shopId: string; n: number }>(sql`
      select shopId, count(*) as n from (
        select shop_id as shopId from store_threads where admin_unread > 0
        union all select shop_id as shopId from store_orders where admin_unread > 0
      ) group by shopId
    `),
    db.all<{ shopId: string; n: number }>(sql`select shop_id as shopId, count(*) as n from appeals where scope = 'shop' and status = 'new' group by shop_id`),
    db.all<{ siteAppeals: number; reportedPosts: number; security: number }>(sql`
      select (select count(*) from appeals where scope = 'site' and status = 'new') as siteAppeals,
        (select count(distinct r.post_id) from post_reports r join reading_posts p on p.id = r.post_id) as reportedPosts,
        (select count(*) from security_events where resolved_at is null) as security
    `),
  ]);
  const salesBy = new Map(perShop.map((row) => [row.shopId, row]));
  const waitingBy = new Map(waiting.map((row) => [row.shopId, Number(row.n)]));
  const appealsBy = new Map(appeals.map((row) => [row.shopId, Number(row.n)]));
  const rows: MarketShopRow[] = shops
    .filter((shop) => shop.status === "active" || shop.status === "suspended")
    .map(({ id, slug, name, color, logoUrl, status, books: listed }) => ({
      id, slug, name, color, logoUrl, status, books: listed, ...toTotals(salesBy.get(id)), waiting: waitingBy.get(id) ?? 0, appeals: appealsBy.get(id) ?? 0,
    }));
  rows.sort((a, b) => b.revenue - a.revenue || b.orders - a.orders || a.name.localeCompare(b.name));
  return {
    period,
    counts: {
      pendingShops: shops.filter((shop) => shop.status === "pending").length,
      shopAppeals: appeals.reduce((sum, row) => sum + Number(row.n), 0),
      siteAppeals: Number(counts.siteAppeals),
      reportedPosts: Number(counts.reportedPosts),
      security: Number(counts.security),
    },
    totals,
    previous,
    shops: rows,
  };
}
