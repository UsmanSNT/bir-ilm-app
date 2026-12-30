/** Izoh, sharh yoki kitobxon ustidan shikoyat: admin panelidagi «Murojaat va shikoyatlar» ga tushadi. */
import { and, eq, gte, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, badRequest, notFound } from "@/server/http/errors";
import { REPORT_LIMITS, type ReportInput, type ReportTarget } from "@/shared/contract";
import { notifyUsers, siteAdminIds } from "./admin-alerts";
import { requireSignedIn } from "./community";
import { setBlocked } from "./user-blocks";

const { appeals, bookReviews, comments, postReplies, users } = schema;
const DAY_MS = 24 * 60 * 60 * 1000;
const LABELS: Record<ReportTarget, string> = {
  user: "Kitobxon",
  talk: "Jonli suhbat qatnashchisi",
  reply: "Post izohi",
  bookComment: "Kitob izohi",
  review: "Kitob sharhi",
};

async function findTarget(db: Database, target: ReportTarget, id: string): Promise<{ userId: string; body: string } | undefined> {
  if (target === "reply") return db.query.postReplies.findFirst({ where: eq(postReplies.id, id), columns: { userId: true, body: true } });
  if (target === "bookComment") return db.query.comments.findFirst({ where: eq(comments.id, Number(id)), columns: { userId: true, body: true } });
  if (target === "review") return db.query.bookReviews.findFirst({ where: eq(bookReviews.id, Number(id)), columns: { userId: true, body: true } });
  return { userId: id, body: "" };
}

export async function createReport(db: Database, userId: string, input: ReportInput): Promise<{ sent: true }> {
  await requireSignedIn(db, userId, "Shikoyat qilish");
  const found = await findTarget(db, input.target, input.id);
  const author = found && (await db.query.users.findFirst({ where: eq(users.id, found.userId), columns: { id: true, name: true } }));
  if (!found || !author) throw notFound("Topilmadi — balki allaqachon o'chirilgandir.");
  if (author.id === userId) throw badRequest("O'zingiz ustingizdan shikoyat qilib bo'lmaydi.");

  const now = Date.now();
  const [today] = await db
    .select({ n: sql<number>`count(*)` })
    .from(appeals)
    .where(and(eq(appeals.userId, userId), eq(appeals.kind, "complaint"), gte(appeals.createdAt, new Date(now - DAY_MS).toISOString())));
  if (Number(today?.n ?? 0) >= REPORT_LIMITS.perDay) throw new ApiException("rate_limited", "Bugun juda ko'p shikoyat yubordingiz. Ertaga davom eting.", 429);

  const body = [
    `${LABELS[input.target]}: ${author.name}`,
    found.body && `Matni: «${found.body.slice(0, 500)}»`,
    `Sabab: ${input.reason || "ko'rsatilmagan"}`,
    `ID: ${author.id}`,
  ].filter(Boolean).join("\n");
  await db.insert(appeals).values({ scope: "site", kind: "complaint", body, userId, createdAt: new Date(now).toISOString() });
  void siteAdminIds(db).then((ids) => notifyUsers(db, ids, `🚩 Shikoyat\n\n${body}`, "Shikoyat: kitobxon ustidan")).catch(() => undefined);
  if (input.block) await setBlocked(db, userId, { userId: author.id, blocked: true });
  return { sent: true };
}
