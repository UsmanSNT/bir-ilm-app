/**
 * Book Store: vitrina, savat, buyurtmalar va kitob sharhlari.
 *
 * Narx va summa HAR DOIM serverda, bazadagi `books.price` dan hisoblanadi —
 * mijoz yuborgan narxga ishonilmaydi. Savat serverda saqlanadi, shuning uchun
 * web va mobil ilovada bir xil ko'rinadi.
 */
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, badRequest, notFound, validationFailed } from "@/server/http/errors";
import { requireSignedIn } from "./community";
import { orderMessageStatements, orderStatusStatements } from "./store-chat";
import { activeSalePrice, withItems } from "./store-order-view";
import { getStoreSettings } from "./store-settings";
import { parseTags } from "./books";
import { ensureUser } from "./social";
import { isSelfDeleted } from "./user-status";
import { purgeStoreData } from "./account-delete";
import { notBlocked } from "./user-blocks";
import { alertAdminsOfCancel, alertAdminsOfOrder } from "./admin-alerts";
import { deliveryFeeFor, ebookAccessFor, ebookSourceOf, MAIN_SHOP_ID, storeToday } from "@/shared/contract";
import type {
  OrderDelivery,
  BookReview,
  CartInput,
  MyReview,
  CartLine,
  OrderStatus,
  PlaceOrderInput,
  ReviewInput,
  ReviewSummary,
  StoreBook,
  StoreOrder,
} from "@/shared/contract";

const { books, bookReviews, bookReviewVotes, shops, storeCartItems, storeMessages, storeOrders, storeOrderItems, users } = schema;

// Jadval nomlari to'g'ridan-to'g'ri: drizzle korrelyatsion subquery'da ustunni jadvalsiz yozadi.
const ratingSql = sql<number>`coalesce((select avg(rating) from book_reviews where book_reviews.book_id = books.id), 0)`;
const reviewsSql = sql<number>`(select count(*) from book_reviews where book_reviews.book_id = books.id)`;
// Elektron shakli bo'lsa — hamma boshlang'ich qismini o'qiy oladi (matnning o'zi bu yerda o'qilmaydi).
const ebookCharsSql = sql<number | null>`(select chars from book_ebooks where book_ebooks.book_id = books.id)`;
const ebookUpdatedSql = sql<string | null>`(select updated_at from book_ebooks where book_ebooks.book_id = books.id)`;
const ebookSourceNameSql = sql<string | null>`(select source_name from book_ebooks where book_ebooks.book_id = books.id)`;
const ebookSourceUrlSql = sql<string | null>`(select source_url from book_ebooks where book_ebooks.book_id = books.id)`;

/**
 * Sotuvdagi mahsulot: do'kon turidagi, narxi qo'yilgan va do'koni faol. Kutubxona (suhbat) kitoblari,
 * tasdiqlanmagan yoki to'xtatilgan do'kon kitoblari bu yerga kirmaydi.
 */
const onSale = and(
  eq(books.kind, "store"),
  gt(books.price, 0),
  sql`exists (select 1 from shops s where s.id = ${books.shopId} and s.status = 'active')`,
);

function coverUrl(id: string, file: string | null, updatedAt: string): string | null {
  return file ? `/media/books/${id}/${file}?v=${encodeURIComponent(updatedAt)}` : null;
}

/** Sotuvdagi kitoblar (narxi > 0, do'koni faol), avval haftaning kitobi, keyin yangilari. `shopId` — bitta do'kon vitrinasi. */
export async function listStoreBooks(db: Database, shopId?: string): Promise<StoreBook[]> {
  const rows = await db
    .select({
      id: books.id,
      title: books.title,
      author: books.author,
      summary: books.summary,
      color: books.color,
      coverFile: books.coverFile,
      updatedAt: books.updatedAt,
      pages: books.pages,
      price: books.price,
      salePrice: books.salePrice,
      saleUntil: books.saleUntil,
      stock: books.stock,
      tags: books.tags,
      featured: books.featured,
      createdAt: books.createdAt,
      category: books.category,
      shopId: sql<string>`${shops.id}`.as("shop_id_out"),
      shopSlug: shops.slug,
      shopName: sql<string>`${shops.name}`.as("shop_name"),
      rating: ratingSql,
      reviews: reviewsSql,
      ebookChars: ebookCharsSql,
      ebookUpdatedAt: ebookUpdatedSql,
      ebookSourceName: ebookSourceNameSql,
      ebookSourceUrl: ebookSourceUrlSql,
    })
    .from(books)
    .innerJoin(shops, eq(shops.id, books.shopId))
    .where(shopId ? and(onSale, eq(books.shopId, shopId)) : onSale)
    .orderBy(desc(books.active), desc(books.createdAt));

  const today = storeToday();
  return rows.map(({ coverFile, updatedAt, rating, reviews, ebookChars, ebookUpdatedAt, ebookSourceName, ebookSourceUrl, tags, ...row }) => ({
    ...row,
    salePrice: activeSalePrice(row, today),
    saleUntil: activeSalePrice(row, today) ? row.saleUntil : null,
    tags: parseTags(tags),
    coverUrl: coverUrl(row.id, coverFile, updatedAt),
    hasAudio: false,
    rating: Math.round(Number(rating) * 10) / 10,
    reviews: Number(reviews),
    ebook: ebookUpdatedAt
      ? { access: ebookAccessFor("store"), chars: Number(ebookChars), updatedAt: ebookUpdatedAt, source: ebookSourceOf(ebookSourceName ?? "", ebookSourceUrl ?? "") }
      : null,
  }));
}

// ── Savat ───────────────────────────────────────────────────────────

/** Savat: sotuvdan olingan kitoblar avtomatik tushib qoladi. */
export async function getCart(db: Database, userId: string): Promise<CartLine[]> {
  return db
    .select({ bookId: storeCartItems.bookId, qty: storeCartItems.qty })
    .from(storeCartItems)
    .innerJoin(books, eq(books.id, storeCartItems.bookId))
    .where(and(eq(storeCartItems.userId, userId), onSale))
    .orderBy(storeCartItems.updatedAt);
}

/** Savatni to'liq almashtiradi (mijoz holati — yagona manba). */
export async function replaceCart(db: Database, userId: string, input: CartInput): Promise<CartLine[]> {
  const ids = input.items.map((item) => item.bookId);
  if (ids.length) {
    const forSale = await db
      .select({ id: books.id })
      .from(books)
      .where(and(inArray(books.id, ids), onSale));
    const known = new Set(forSale.map((row) => row.id));
    const missing = ids.filter((id) => !known.has(id));
    if (missing.length) throw validationFailed({ items: ["Ba'zi kitoblar sotuvda yo'q."] });
  }

  await ensureUser(db, userId);
  await db.batch([
    db.delete(storeCartItems).where(eq(storeCartItems.userId, userId)),
    ...input.items.map((item) => db.insert(storeCartItems).values({ userId, bookId: item.bookId, qty: item.qty })),
  ]);
  return getCart(db, userId);
}

// ── Buyurtmalar ─────────────────────────────────────────────────────


export async function listOrders(db: Database, userId: string): Promise<StoreOrder[]> {
  const rows = await db
    .select()
    .from(storeOrders)
    .where(eq(storeOrders.userId, userId))
    .orderBy(desc(storeOrders.createdAt))
    .limit(50);
  return withItems(db, rows);
}

/**
 * Buyurtma: serverdagi savatdan, bazadagi narxlar bilan. Bitta tranzaksiya
 * (buyurtma + qatorlar + savatni tozalash). Bir xil `id` qayta yuborilsa —
 * mavjud buyurtma qaytadi (tarmoq uzilishidan keyingi takror xavfsiz).
 */
export async function placeOrder(db: Database, userId: string, input: PlaceOrderInput): Promise<StoreOrder> {
  await requireSignedIn(db, userId, "Buyurtma berish");

  const existing = await findOwnOrder(db, userId, input.id);
  if (existing) return existing;

  const cartRows = await db
    .select({ bookId: books.id, shopId: books.shopId, title: books.title, price: books.price, salePrice: books.salePrice, saleUntil: books.saleUntil, stock: books.stock, qty: storeCartItems.qty })
    .from(storeCartItems)
    .innerJoin(books, eq(books.id, storeCartItems.bookId))
    .where(and(eq(storeCartItems.userId, userId), onSale));
  if (!cartRows.length) throw badRequest("Savat bo'sh.");
  // Bitta buyurtma — bitta do'kon. Boshqa do'konlar kitoblari savatda qoladi.
  const cartShops = [...new Set(cartRows.map((row) => row.shopId ?? MAIN_SHOP_ID))];
  const shopId = input.shopId ?? (cartShops.length === 1 ? cartShops[0] : null);
  if (!shopId) throw validationFailed({ shopId: ["Savatda bir nechta do‘kon kitoblari bor: qaysi do‘kon buyurtmasini rasmiylashtirasiz?"] });
  const rows = cartRows.filter((row) => (row.shopId ?? MAIN_SHOP_ID) === shopId);
  if (!rows.length) throw badRequest("Savatda bu do‘kon kitoblari yo‘q.");
  const short = rows.filter((row) => row.stock !== null && row.stock < row.qty);
  if (short.length) {
    throw validationFailed({ items: short.map((row) => (row.stock ? `«${row.title}»: omborda ${row.stock} ta qoldi.` : `«${row.title}» tugagan.`)) }, "Ba'zi kitoblar omborda yetarli emas.");
  }

  // Narx — chegirma bo'lsa chegirma narxi; buyurtma qatorida muzlatiladi.
  const today = storeToday();
  const lines = rows.map((row) => ({ bookId: row.bookId, title: row.title, qty: row.qty, price: activeSalePrice(row, today) || row.price }));
  const itemsTotal = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  const settings = await getStoreSettings(db, shopId);
  const delivery: OrderDelivery = input.delivery === "pickup" && settings.pickupEnabled ? "pickup" : "post";
  const deliveryFee = deliveryFeeFor(settings, itemsTotal, delivery);
  const total = itemsTotal + deliveryFee;
  const address = delivery === "pickup" ? input.address || settings.pickupAddress || "O‘zi olib ketadi" : input.address;
  if (delivery === "post" && address.length < 8) throw validationFailed({ address: ["Manzilni to‘liqroq yozing."] });
  const stamp = new Date().toISOString();
  const order = { ...input, shopId, address, delivery, deliveryFee };
  try {
    await db.batch([
      db.insert(storeOrders).values({ ...order, userId, total, createdAt: stamp, updatedAt: stamp }),
      ...lines.map((line) => db.insert(storeOrderItems).values({ orderId: input.id, ...line })),
      ...stockStatements(db, lines, -1),
      db.delete(storeCartItems).where(and(eq(storeCartItems.userId, userId), inArray(storeCartItems.bookId, lines.map((line) => line.bookId)))),
      // Buyurtma xaridorning shu do'kon bilan chatiga ham tushadi — xodim shu yerda hisob raqam yuboradi.
      ...orderMessageStatements(db, userId, { ...order, total, lines }),
    ]);
  } catch (error) {
    // Parallel takroriy so'rov birinchi yozgan bo'lishi mumkin.
    const raced = await findOwnOrder(db, userId, input.id);
    if (raced) return raced;
    throw error;
  }

  const created = await findOwnOrder(db, userId, input.id);
  if (!created) throw notFound("Buyurtma topilmadi.");
  // Adminga xabar (Telegram/email): buyurtmani sekinlashtirmaydi va xatosi uni buzmaydi.
  void alertAdminsOfOrder(db, created).catch((error) => console.error("[store] admin xabari ketmadi:", error));
  return created;
}

/** Omborni o'zgartirish: `sign` -1 — buyurtma (kamayadi, 0 dan pastga tushmaydi), +1 — bekor qilindi (qaytadi). Hisobsiz kitobga tegmaydi. */
function stockStatements(db: Database, lines: { bookId: string; qty: number }[], sign: 1 | -1) {
  return lines.map((line) =>
    db
      .update(books)
      .set({ stock: sql`max(${books.stock} + ${sign * line.qty}, 0)` })
      .where(and(eq(books.id, line.bookId), sql`${books.stock} is not null`)),
  );
}

async function findOwnOrder(db: Database, userId: string, id: string): Promise<StoreOrder | null> {
  const row = await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, id) });
  if (!row) return null;
  if (row.userId !== userId) throw new ApiException("bad_request", "Buyurtma raqami band. Qayta urinib ko'ring.", 409);
  const [order] = await withItems(db, [row]);
  return order;
}

/** Do'kon xodimi: shu do'konning buyurtmalari (holat bo'yicha filtr). */
export async function listAllOrders(db: Database, shopId: string, status?: OrderStatus): Promise<StoreOrder[]> {
  const rows = await db
    .select()
    .from(storeOrders)
    .where(status ? and(eq(storeOrders.shopId, shopId), eq(storeOrders.status, status)) : eq(storeOrders.shopId, shopId))
    .orderBy(desc(storeOrders.createdAt))
    .limit(200);
  return withItems(db, rows);
}

async function orderView(db: Database, id: string): Promise<StoreOrder> {
  const fresh = await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, id) });
  if (!fresh) throw notFound("Buyurtma topilmadi.");
  const [order] = await withItems(db, [fresh]);
  return order;
}

const orderLines = (db: Database, id: string) =>
  db.select({ bookId: storeOrderItems.bookId, qty: storeOrderItems.qty }).from(storeOrderItems).where(eq(storeOrderItems.orderId, id));

/**
 * Holatni almashtiradi — faqat u hali `from` bo'lsa (compare-and-swap). Shu orada boshqa so'rov (xodim yoki
 * xaridor) holatni o'zgartirgan bo'lsa `false`: ombor ikki marta qaytmaydi va holat xabari takrorlanmaydi.
 */
async function swapStatus(db: Database, id: string, from: OrderStatus, to: OrderStatus): Promise<boolean> {
  const won = await db
    .update(storeOrders)
    .set({ status: to, updatedAt: new Date().toISOString() })
    .where(and(eq(storeOrders.id, id), eq(storeOrders.status, from)))
    .returning({ id: storeOrders.id });
  return won.length > 0;
}

/** Do'kon xodimi: holatni o'zgartiradi. Boshqa do'kon buyurtmasi — «topilmadi». Xaridor yozishmasiga holat xabari tushadi. */
export async function setOrderStatus(db: Database, shopId: string, id: string, status: OrderStatus, adminId: string): Promise<StoreOrder> {
  const row = await db.query.storeOrders.findFirst({ where: and(eq(storeOrders.id, id), eq(storeOrders.shopId, shopId)) });
  if (!row) throw notFound("Buyurtma topilmadi.");
  if (row.status !== status) {
    if (!(await swapStatus(db, id, row.status, status))) {
      throw new ApiException("bad_request", "Buyurtma holati shu orada o‘zgardi. Yangilab, qayta urinib ko‘ring.", 409);
    }
    // Bekor qilinsa — nusxalar omborga qaytadi; qayta ochilsa — yana olinadi.
    const restock = status === "cancelled" ? 1 : row.status === "cancelled" ? -1 : 0;
    const items = restock ? await orderLines(db, id) : [];
    await db.batch([...orderStatusStatements(db, adminId, row, status), ...(restock ? stockStatements(db, items, restock) : [])]);
    // Xaridor hisobini o'chirgan bo'lsa, buyurtma yakunlangach uning manzili va yozishmasi ham o'chadi.
    if (await isSelfDeleted(db, row.userId)) await purgeStoreData(db, row.userId);
  }
  return orderView(db, id);
}

/** Buyurtmada xodim hali tekshirmagan to'lov cheki bormi. */
async function hasPendingReceipt(db: Database, orderId: string): Promise<boolean> {
  const row = await db.query.storeMessages.findFirst({
    where: and(eq(storeMessages.orderId, orderId), eq(storeMessages.receiptStatus, "pending")),
    columns: { id: true },
  });
  return Boolean(row);
}

/**
 * Xaridor o'z buyurtmasini bekor qiladi — faqat to'lovdan oldin: holat «yangi» va tekshirilayotgan chek yo'q.
 * Chek yuborilgan yoki to'lov tasdiqlangan bo'lsa — pul masalasi, faqat do'kon orqali.
 * Takroriy so'rov (ikki marta bosish) xato bermaydi: bekor qilingan buyurtma qaytadi.
 * Natija: ombor qaytadi, buyurtma chatiga sababi bilan tizim xabari tushadi (xodimlarga yangi xabar), xodimlarga Telegram/email.
 */
export async function cancelOwnOrder(db: Database, userId: string, id: string, reason = ""): Promise<StoreOrder> {
  const row = await db.query.storeOrders.findFirst({ where: and(eq(storeOrders.id, id), eq(storeOrders.userId, userId)) });
  if (!row) throw notFound("Buyurtma topilmadi.");
  if (row.status === "cancelled") return orderView(db, id);
  if (row.status !== "new") throw badRequest("To‘lov tasdiqlangan buyurtmani bekor qilish uchun do‘konga yozing.");
  if (await hasPendingReceipt(db, id)) throw badRequest("To‘lov cheki yuborilgan. Bekor qilish uchun do‘konga yozing.");
  if (!(await swapStatus(db, id, "new", "cancelled"))) {
    const now = await orderView(db, id);
    if (now.status === "cancelled") return now;
    throw badRequest("To‘lov tasdiqlangan buyurtmani bekor qilish uchun do‘konga yozing.");
  }
  const items = await orderLines(db, id);
  await db.batch([...orderStatusStatements(db, userId, row, "cancelled", "user", reason), ...stockStatements(db, items, 1)]);
  const order = await orderView(db, id);
  void alertAdminsOfCancel(db, order, reason).catch((error) => console.error("[store] bekor qilish xabari ketmadi:", error));
  return order;
}

// ── Sharhlar ────────────────────────────────────────────────────────

/** Xaridorning barcha baholari — eng yangisi birinchi. */
export async function listMyReviews(db: Database, userId: string): Promise<MyReview[]> {
  const rows = await db
    .select({
      bookId: bookReviews.bookId,
      rating: bookReviews.rating,
      body: bookReviews.body,
      reviewUpdatedAt: sql<string>`${bookReviews.updatedAt}`.as("review_updated_at"),
      title: books.title,
      author: books.author,
      coverFile: books.coverFile,
      bookUpdatedAt: sql<string>`${books.updatedAt}`.as("book_updated_at"),
    })
    .from(bookReviews)
    .innerJoin(books, eq(books.id, bookReviews.bookId))
    .where(eq(bookReviews.userId, userId))
    .orderBy(desc(bookReviews.updatedAt));
  return rows.map(({ coverFile, bookUpdatedAt, reviewUpdatedAt, ...row }) => ({
    ...row,
    updatedAt: reviewUpdatedAt,
    coverUrl: coverUrl(row.bookId, coverFile, bookUpdatedAt),
  }));
}

/** Kitob sahifasida ko'rsatiladigan eng yangi sharhlar soni. */
const REVIEW_PAGE = 100;

const reviewColumns = {
  id: bookReviews.id,
  userId: bookReviews.userId,
  name: users.name,
  rating: bookReviews.rating,
  body: bookReviews.body,
  updatedAt: bookReviews.updatedAt,
};

/** «Foydali» ovozlari va ko'rayotganning ovozi — sharhlar ro'yxatiga qo'shiladi. */
async function withVotes(db: Database, rows: (Omit<BookReview, "mine" | "helpful" | "voted">)[], viewerId: string): Promise<BookReview[]> {
  const ids = rows.map((row) => row.id);
  const votes = ids.length
    ? await db
        .select({ reviewId: bookReviewVotes.reviewId, n: sql<number>`count(*)`, mine: sql<number>`sum(case when ${bookReviewVotes.userId} = ${viewerId} then 1 else 0 end)` })
        .from(bookReviewVotes)
        .where(inArray(bookReviewVotes.reviewId, ids))
        .groupBy(bookReviewVotes.reviewId)
    : [];
  const byId = new Map(votes.map((v) => [v.reviewId, v]));
  return rows.map((row) => ({ ...row, mine: row.userId === viewerId, helpful: Number(byId.get(row.id)?.n ?? 0), voted: Number(byId.get(row.id)?.mine ?? 0) > 0 }));
}

export async function listReviews(db: Database, bookId: string, viewerId: string): Promise<ReviewSummary> {
  const rows = await db
    .select(reviewColumns)
    .from(bookReviews)
    .innerJoin(users, eq(users.id, bookReviews.userId))
    .where(and(eq(bookReviews.bookId, bookId), notBlocked(viewerId, bookReviews.userId)))
    .orderBy(desc(bookReviews.updatedAt))
    .limit(REVIEW_PAGE);

  const items: BookReview[] = await withVotes(db, rows, viewerId);
  // Sahifa to'lgan bo'lsa, ko'rayotganning eskiroq sharhi undan tashqarida qolgan bo'lishi mumkin: uni alohida
  // qo'shamiz, aks holda kitob sahifasi «hali baholamagansiz» deb ko'rsatadi. (book_id, user_id) — noyob indeks.
  if (rows.length === REVIEW_PAGE && !items.some((item) => item.mine)) {
    const [own] = await db
      .select(reviewColumns)
      .from(bookReviews)
      .innerJoin(users, eq(users.id, bookReviews.userId))
      .where(and(eq(bookReviews.bookId, bookId), eq(bookReviews.userId, viewerId)))
      .limit(1);
    if (own) items.push(...(await withVotes(db, [own], viewerId)));
  }
  const spread = await db
    .select({ rating: bookReviews.rating, n: sql<number>`count(*)` })
    .from(bookReviews)
    .where(eq(bookReviews.bookId, bookId))
    .groupBy(bookReviews.rating);
  const distribution: ReviewSummary["distribution"] = [0, 0, 0, 0, 0];
  for (const row of spread) if (row.rating >= 1 && row.rating <= 5) distribution[row.rating - 1] = Number(row.n);
  const count = distribution.reduce((a, b) => a + b, 0);
  const average = count ? distribution.reduce((sum, n, i) => sum + n * (i + 1), 0) / count : 0;
  return { average: Math.round(average * 10) / 10, count, distribution, items };
}

/** Har kitobxon har kitobga bitta sharh; qayta yozsa yangilanadi. */
export async function saveReview(db: Database, userId: string, bookId: string, input: ReviewInput): Promise<ReviewSummary> {
  await requireSignedIn(db, userId, "Sharh yozish");
  const book = await db.query.books.findFirst({ where: eq(books.id, bookId), columns: { id: true } });
  if (!book) throw notFound("Kitob topilmadi.");

  const stamp = new Date().toISOString();
  await db
    .insert(bookReviews)
    .values({ bookId, userId, rating: input.rating, body: input.body, createdAt: stamp, updatedAt: stamp })
    .onConflictDoUpdate({
      target: [bookReviews.bookId, bookReviews.userId],
      set: { rating: input.rating, body: input.body, updatedAt: stamp },
    });
  return listReviews(db, bookId, userId);
}

/** «Foydali» ovozi: qo'yish yoki olib tashlash. O'z sharhiga ovoz berib bo'lmaydi. */
export async function voteReview(db: Database, userId: string, reviewId: number, helpful: boolean): Promise<ReviewSummary> {
  await requireSignedIn(db, userId, "Sharhni baholash");
  const review = await db.query.bookReviews.findFirst({ where: eq(bookReviews.id, reviewId), columns: { bookId: true, userId: true } });
  if (!review) throw notFound("Sharh topilmadi.");
  if (review.userId === userId) throw badRequest("O‘z sharhingizga ovoz berib bo‘lmaydi.");
  if (helpful) await db.insert(bookReviewVotes).values({ reviewId, userId }).onConflictDoNothing();
  else await db.delete(bookReviewVotes).where(and(eq(bookReviewVotes.reviewId, reviewId), eq(bookReviewVotes.userId, userId)));
  return listReviews(db, review.bookId, userId);
}

export async function deleteReview(db: Database, userId: string, bookId: string): Promise<ReviewSummary> {
  await db.delete(bookReviews).where(and(eq(bookReviews.bookId, bookId), eq(bookReviews.userId, userId)));
  return listReviews(db, bookId, userId);
}

/** AI uchun qisqa katalog matni (faqat sotuvdagi kitoblar). */
export async function catalogForAi(db: Database): Promise<{ text: string; books: StoreBook[] }> {
  const list = await listStoreBooks(db);
  const text = list
    .map((b) => `${b.id} | ${b.title} | ${b.author} | ${b.shopName} | ${b.category || "—"} | ₩${b.salePrice || b.price} | ${b.pages} bet${b.tags.length ? ` | ${b.tags.join(", ")}` : ""}${b.stock === 0 ? " | tugagan" : ""}`)
    .join("\n");
  return { text, books: list };
}

