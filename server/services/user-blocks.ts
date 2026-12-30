/** Kitobxonni bloklash: u yozgan post va izohlar bloklaganga ko'rinmaydi, o'zi esa unga yoza, reaksiya bildira olmaydi. */
import { and, desc, eq, or, sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { badRequest, notFound } from "@/server/http/errors";
import type { BlockedUser, BlockUserInput } from "@/shared/contract";
import { requireSignedIn } from "./community";

const { notifications, readerFollows, userBlocks, users } = schema;

export const BLOCKED_MESSAGE = "Bu kitobxon sizni bloklagan.";

/** Ro'yxat so'rovlari uchun shart: muallif ko'ruvchi tomonidan bloklanmagan. */
export const notBlocked = (viewerId: string, author: SQLiteColumn): SQL =>
  sql`${author} not in (select blocked_id from user_blocks where user_id = ${viewerId})`;

/** `ownerId` `actorId` ni bloklaganmi. */
export async function isBlockedBy(db: Database, ownerId: string, actorId: string): Promise<boolean> {
  const row = await db.query.userBlocks.findFirst({
    where: and(eq(userBlocks.userId, ownerId), eq(userBlocks.blockedId, actorId)),
    columns: { userId: true },
  });
  return Boolean(row);
}

export async function listBlocked(db: Database, userId: string): Promise<BlockedUser[]> {
  return db
    .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
    .from(userBlocks)
    .innerJoin(users, eq(users.id, userBlocks.blockedId))
    .where(eq(userBlocks.userId, userId))
    .orderBy(desc(userBlocks.createdAt));
}

export async function setBlocked(db: Database, userId: string, input: BlockUserInput): Promise<BlockedUser[]> {
  await requireSignedIn(db, userId, "Bloklash");
  const target = input.userId;
  if (target === userId) throw badRequest("O'zingizni bloklab bo'lmaydi.");
  if (!input.blocked) {
    await db.delete(userBlocks).where(and(eq(userBlocks.userId, userId), eq(userBlocks.blockedId, target)));
    return listBlocked(db, userId);
  }
  if (!(await db.query.users.findFirst({ where: eq(users.id, target), columns: { id: true } }))) throw notFound("Kitobxon topilmadi.");
  await db.batch([
    db.insert(userBlocks).values({ userId, blockedId: target }).onConflictDoNothing(),
    // Obuna ikki tomondan ham uziladi, undan kelgan bildirishnomalar o'chadi.
    db.delete(readerFollows).where(or(
      and(eq(readerFollows.followerId, userId), eq(readerFollows.followedId, target)),
      and(eq(readerFollows.followerId, target), eq(readerFollows.followedId, userId)),
    )),
    db.delete(notifications).where(and(eq(notifications.userId, userId), eq(notifications.actorId, target))),
  ]);
  return listBlocked(db, userId);
}
