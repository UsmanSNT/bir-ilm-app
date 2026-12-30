/**
 * Kitob izohlari: sahifalash, yozish, tahrirlash va o'chirish.
 *
 * Qoidalar:
 *  - Yozish, tahrirlash va o'chirish hisobga kirishni talab qiladi (jamoat postlari bilan bir xil).
 *  - Tahrirlash faqat muallif uchun. O'chirish muallif yoki moderator/admin uchun.
 *  - Muallif identifikatori (userId) javobda berilmaydi — faqat `mine` bayrog'i.
 *  - Ism mijozdan emas, serverdagi profildan olinadi (boshqa odam nomidan yozib bo'lmaydi).
 *  - Tezlik chegarasi bitta SQL bayonotda tekshiriladi: parallel so'rovlar chegarani aylanib o'tolmaydi.
 */
import { and, desc, eq, lt, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, forbidden, notFound } from "@/server/http/errors";
import { canModerate, type UserRole } from "@/shared/contract/roles";
import type { BookComment, BookCommentPage, ListCommentsQuery } from "@/shared/contract/library";
import { requireSignedIn } from "./community";
import { getUserRole } from "./roles";
import { ensureUser } from "./social";
import { notBlocked } from "./user-blocks";
import { resolveName, touchActivity } from "./library";

const { books, comments, users } = schema;

/** Spam chegarasi: bir foydalanuvchi shu oynada (daqiqa) ko'pi bilan shuncha izoh yozadi. */
export const COMMENT_RATE = { windowMinutes: 10, max: 20 } as const;

type CommentRow = {
  id: number;
  bookId: string;
  userId: string;
  userName: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
};

const commentColumns = {
  id: comments.id,
  bookId: comments.bookId,
  userId: comments.userId,
  userName: comments.userName,
  body: comments.body,
  createdAt: comments.createdAt,
  editedAt: comments.editedAt,
};

/** So'rovchi nuqtai nazaridan izohni ochiq ko'rinishga o'tkazadi. */
function toPublic(row: CommentRow, role: UserRole, viewer: { userId: string; moderator: boolean }): BookComment {
  const mine = row.userId === viewer.userId;
  return {
    id: row.id,
    bookId: row.bookId,
    name: row.userName,
    role,
    body: row.body,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
    mine,
    canDelete: mine || viewer.moderator,
  };
}

async function assertBookExists(db: Database, bookId: string): Promise<void> {
  const [book] = await db.select({ id: books.id }).from(books).where(eq(books.id, bookId)).limit(1);
  if (!book) throw notFound("Kitob topilmadi.");
}

async function findComment(db: Database, bookId: string, commentId: number): Promise<CommentRow> {
  const [row] = await db
    .select(commentColumns)
    .from(comments)
    .where(and(eq(comments.id, commentId), eq(comments.bookId, bookId)))
    .limit(1);
  if (!row) throw notFound("Izoh topilmadi.");
  return row;
}

/**
 * Kitob izohlari sahifasi. Eng yangi izohlardan boshlanadi; `before` berilsa undan eskirog'i.
 * Javob tartibi: eng eskisi birinchi (suhbat tabiiy o'qiladi).
 */
export async function listBookComments(
  db: Database,
  viewerId: string,
  bookId: string,
  query: ListCommentsQuery,
): Promise<BookCommentPage> {
  await assertBookExists(db, bookId);
  const visible = notBlocked(viewerId, comments.userId);

  const [role, [count], rows] = await Promise.all([
    getUserRole(db, viewerId),
    db.select({ total: sql<number>`count(*)` }).from(comments).where(and(eq(comments.bookId, bookId), visible)),
    db
      .select({ ...commentColumns, role: users.role })
      .from(comments)
      .leftJoin(users, eq(users.id, comments.userId))
      .where(
        query.before === undefined
          ? and(eq(comments.bookId, bookId), visible)
          : and(eq(comments.bookId, bookId), visible, lt(comments.id, query.before)),
      )
      .orderBy(desc(comments.id))
      // Bitta qo'shimcha qator: keyingi sahifa bor-yo'qligini bilish uchun.
      .limit(query.limit + 1),
  ]);

  const hasMore = rows.length > query.limit;
  const page = rows.slice(0, query.limit).reverse();
  const viewer = { userId: viewerId, moderator: canModerate(role) };

  return {
    items: page.map((row) => toPublic(row, row.role ?? "user", viewer)),
    total: count?.total ?? 0,
    nextBefore: hasMore ? page[0].id : null,
  };
}

/**
 * Izohni yozadi. Tezlik chegarasi, kitobning mavjudligi va yozish INSERT ... SELECT ... WHERE
 * bitta bayonotida tekshiriladi — tekshiruv va yozish orasida boshqa so'rov kirib qolmaydi.
 */
export async function createBookComment(
  db: Database,
  userId: string,
  bookId: string,
  body: string,
): Promise<BookComment> {
  await requireSignedIn(db, userId, "Izoh yozish");
  await ensureUser(db, userId);
  const name = await resolveName(db, userId);

  const windowStart = `-${COMMENT_RATE.windowMinutes} minutes`;
  const result = await db.all<CommentRow>(sql`
    INSERT INTO comments (book_id, user_id, user_name, body, demo, created_at)
    SELECT ${bookId}, ${userId}, ${name}, ${body}, 0, CURRENT_TIMESTAMP
    WHERE EXISTS (SELECT 1 FROM books WHERE id = ${bookId})
      AND (SELECT COUNT(*) FROM comments
            WHERE user_id = ${userId}
              AND created_at > datetime('now', ${windowStart})) < ${COMMENT_RATE.max}
    RETURNING id, book_id AS bookId, user_id AS userId, user_name AS userName,
              body, created_at AS createdAt, edited_at AS editedAt
  `);

  const created = result[0];
  if (created) {
    await touchActivity(db, userId, name);
    return toPublic(created, await getUserRole(db, userId), { userId, moderator: false });
  }

  // Yozilmadi: sabab — kitob yo'q yoki tezlik chegarasi.
  await assertBookExists(db, bookId);
  throw new ApiException("rate_limited", "Juda tez izoh yozyapsiz. Birozdan keyin urinib ko'ring.", 429);
}

/** Izohni tahrirlaydi — faqat muallif. */
export async function updateBookComment(
  db: Database,
  userId: string,
  bookId: string,
  commentId: number,
  body: string,
): Promise<BookComment> {
  await requireSignedIn(db, userId, "Tahrirlash");
  const current = await findComment(db, bookId, commentId);
  if (current.userId !== userId) throw forbidden("Faqat o'z izohingizni tahrirlaysiz.");

  const [row] = await db
    .update(comments)
    .set({ body, editedAt: sql`CURRENT_TIMESTAMP` })
    .where(and(eq(comments.id, commentId), eq(comments.userId, userId)))
    .returning(commentColumns);
  // Tahrir paytida izoh o'chirilgan bo'lsa.
  if (!row) throw notFound("Izoh topilmadi.");

  return toPublic(row, await getUserRole(db, userId), { userId, moderator: false });
}

/** Izohni o'chiradi — muallif yoki moderator/admin. */
export async function deleteBookComment(
  db: Database,
  userId: string,
  bookId: string,
  commentId: number,
): Promise<{ id: number }> {
  await requireSignedIn(db, userId, "O'chirish");
  const current = await findComment(db, bookId, commentId);
  const role = await getUserRole(db, userId);
  const isAuthor = current.userId === userId;
  if (!isAuthor && !canModerate(role)) throw forbidden("Faqat o'z izohingizni yoki moderator o'chiradi.");

  const removed = await db
    .delete(comments)
    .where(eq(comments.id, commentId))
    .returning({ id: comments.id });
  if (removed.length === 0) throw notFound("Izoh topilmadi.");

  // Moderator boshqa odamning izohini o'chirdi — audit uchun qayd (matn yozilmaydi).
  if (!isAuthor) {
    console.info(JSON.stringify({ event: "book_comment_removed_by_moderator", bookId, commentId, role }));
  }
  return { id: commentId };
}
