/**
 * Hisobni egasi o'zi o'chiradi (qaytarib bo'lmaydi).
 *
 * Shaxsiy ma'lumot va yozganlari butunlay yo'q qilinadi. `users` qatori nomsiz bo'lib qoladi: do'konlarning
 * buyurtma tarixi va o'tgan suhbatlar unga bog'langan. Yakunlanmagan buyurtma yetkazilishi uchun ism, telefon
 * va manzil saqlanadi — buyurtma yakunlangach `purgeStoreData` ularni ham tozalaydi.
 * Yangi jadvalda foydalanuvchi ma'lumoti saqlansa, shu yerga ham qo'shing (tests/account-delete-v1.mjs tekshiradi).
 */
import { rm } from "node:fs/promises";
import path from "node:path";
import { and, eq, inArray, isNull, ne, notInArray, or } from "drizzle-orm";
import { verifyPassword } from "@/server/auth/passwords";
import { hasTwoFactor, verifyCurrent } from "@/server/auth/two-factor";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { badRequest } from "@/server/http/errors";
import type { DeleteAccountInput } from "@/shared/contract";
import { removeMediaFiles, removePost, requireSignedIn } from "./community";
import { clearReplyNotifications } from "./notifications";
import { clearProfileImage } from "./profile-media";
import { CHAT_FILE_PATTERN, chatDir } from "./store-chat";

const s = schema;
const FINISHED = ["delivered", "cancelled"] as const;
export const DELETED_NAME = "O‘chirilgan hisob";

/** Do'kondagi shaxsiy ma'lumot: yakunlangan buyurtmalarda faqat hisob-kitob (kitob, narx, holat) qoladi. */
export async function purgeStoreData(db: Database, userId: string): Promise<void> {
  const open = await db
    .select({ id: s.storeOrders.id })
    .from(s.storeOrders)
    .where(and(eq(s.storeOrders.userId, userId), notInArray(s.storeOrders.status, [...FINISHED])));
  const old = and(
    eq(s.storeMessages.userId, userId),
    open.length ? or(isNull(s.storeMessages.orderId), notInArray(s.storeMessages.orderId, open.map((o) => o.id))) : undefined,
  );
  const files = await db.select({ file: s.storeMessages.imageFile }).from(s.storeMessages).where(old);
  await db.delete(s.storeMessages).where(old);
  await db.delete(s.storeThreads).where(eq(s.storeThreads.userId, userId));
  await db
    .update(s.storeOrders)
    .set({ name: DELETED_NAME, phone: "", telegram: "", address: "", note: "" })
    .where(and(eq(s.storeOrders.userId, userId), inArray(s.storeOrders.status, [...FINISHED])));
  const dir = chatDir(userId);
  if (!open.length) await rm(dir, { recursive: true, force: true });
  else await Promise.all(files.map(({ file }) => (file && CHAT_FILE_PATTERN.test(file) ? rm(path.join(dir, file), { force: true }) : null)));
}

export async function deleteOwnAccount(db: Database, userId: string, input: DeleteAccountInput): Promise<void> {
  await requireSignedIn(db, userId, "Hisobni o'chirish");
  const [user, password, shop] = await Promise.all([
    db.query.users.findFirst({ where: eq(s.users.id, userId), columns: { role: true } }),
    db.query.userPasswords.findFirst({ where: eq(s.userPasswords.userId, userId) }),
    db.query.shops.findFirst({ where: and(eq(s.shops.ownerId, userId), ne(s.shops.status, "deleted")), columns: { name: true } }),
  ]);
  // Boshqaruvsiz qolmasin: bu ikki holatda avval vazifa topshiriladi.
  if (user?.role === "admin") throw badRequest("Siz adminsiz. Avval boshqa admin rolingizni olsin, keyin hisobni o'chirasiz.");
  if (shop) throw badRequest(`Siz «${shop.name}» do'koni egasisiz. Avval do'konni yopish yoki topshirish uchun Bir Ilm adminiga yozing.`);
  if (password && !(await verifyPassword(input.password, password.hash))) throw badRequest("Parol noto'g'ri.");
  if ((await hasTwoFactor(db, userId)) && !(await verifyCurrent(db, userId, input.code))) throw badRequest("Ikki bosqichli himoya kodi noto'g'ri.");

  // Avval kirish yopiladi: qolgan qadamlar davomida hisob nomidan yangi narsa yozilmasin.
  const stamp = new Date().toISOString();
  await db.batch([
    db.update(s.users).set({ status: "deleted", statusReason: "Egasi o‘zi o‘chirdi", statusAt: stamp, statusBy: userId, role: "user" }).where(eq(s.users.id, userId)),
    db.delete(s.userSessions).where(eq(s.userSessions.userId, userId)),
    db.delete(s.authAccounts).where(eq(s.authAccounts.userId, userId)),
    db.delete(s.userPasswords).where(eq(s.userPasswords.userId, userId)),
    db.delete(s.userSecurityCodes).where(eq(s.userSecurityCodes.userId, userId)),
    db.delete(s.loginCodes).where(eq(s.loginCodes.userId, userId)),
    db.delete(s.loginChallenges).where(eq(s.loginChallenges.userId, userId)),
    db.delete(s.passwordResets).where(eq(s.passwordResets.userId, userId)),
  ]);

  // Postlar (rasm-videolari bilan), izohlar va postga bog'lanmay qolgan yuklamalar.
  for (const post of await db.select({ id: s.readingPosts.id }).from(s.readingPosts).where(eq(s.readingPosts.userId, userId))) await removePost(db, post.id);
  const replies = await db.delete(s.postReplies).where(eq(s.postReplies.userId, userId)).returning({ id: s.postReplies.id });
  for (let i = 0; i < replies.length; i += 50) await clearReplyNotifications(db, replies.slice(i, i + 50).map((r) => r.id));
  await removeMediaFiles(await db.delete(s.postMedia).where(eq(s.postMedia.userId, userId)).returning({ id: s.postMedia.id, file: s.postMedia.file }));
  await clearProfileImage(db, userId, "avatar");
  await clearProfileImage(db, userId, "cover");
  await purgeStoreData(db, userId);

  await db.batch([
    db.delete(s.postReactions).where(eq(s.postReactions.userId, userId)),
    db.delete(s.postReports).where(eq(s.postReports.userId, userId)),
    db.delete(s.postViews).where(eq(s.postViews.viewerId, userId)),
    db.delete(s.notifications).where(or(eq(s.notifications.userId, userId), eq(s.notifications.actorId, userId))),
    db.delete(s.notificationReads).where(eq(s.notificationReads.userId, userId)),
    db.delete(s.readerFollows).where(or(eq(s.readerFollows.followerId, userId), eq(s.readerFollows.followedId, userId))),
    db.delete(s.userBlocks).where(or(eq(s.userBlocks.userId, userId), eq(s.userBlocks.blockedId, userId))),
    db.delete(s.focusSessions).where(eq(s.focusSessions.userId, userId)),
    db.delete(s.bookMarks).where(eq(s.bookMarks.userId, userId)),
    db.delete(s.readingProgress).where(eq(s.readingProgress.userId, userId)),
    db.delete(s.comments).where(eq(s.comments.userId, userId)),
    db.delete(s.userActivity).where(eq(s.userActivity.userId, userId)),
    db.delete(s.userNotes).where(eq(s.userNotes.userId, userId)),
    db.delete(s.liveMessages).where(eq(s.liveMessages.userId, userId)),
    db.delete(s.liveParticipants).where(eq(s.liveParticipants.userId, userId)),
    db.delete(s.quizResults).where(eq(s.quizResults.userId, userId)),
    db.delete(s.bookReviewVotes).where(eq(s.bookReviewVotes.userId, userId)),
    db.delete(s.bookReviews).where(eq(s.bookReviews.userId, userId)),
    db.delete(s.storeProfiles).where(eq(s.storeProfiles.userId, userId)),
    db.delete(s.storeAddresses).where(eq(s.storeAddresses.userId, userId)),
    db.delete(s.storeWishlist).where(eq(s.storeWishlist.userId, userId)),
    db.delete(s.storeCartItems).where(eq(s.storeCartItems.userId, userId)),
    db.delete(s.shopMembers).where(eq(s.shopMembers.userId, userId)),
    db.delete(s.appeals).where(eq(s.appeals.userId, userId)),
    db.update(s.siteVisits).set({ userId: null }).where(eq(s.siteVisits.userId, userId)),
    db.update(s.users)
      .set({ name: DELETED_NAME, email: null, bio: "", username: null, birthDate: null, gender: null, profession: "" })
      .where(eq(s.users.id, userId)),
  ]);
}
