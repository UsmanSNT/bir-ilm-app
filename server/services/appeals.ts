/** Murojaat va shikoyatlar: foydalanuvchi yuboradi, Bir Ilm admini javob beradi (Bir Ilm sayti va do'konlar haqida). */
import { and, desc, eq, gte, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, badRequest, notFound } from "@/server/http/errors";
import { notifyUsers, siteAdminIds } from "./admin-alerts";
import { requireSignedIn } from "./community";
import { APPEAL_KIND_LABELS, APPEAL_LIMITS, type AdminAppeals, type Appeal, type AppealScope, type AppealStatus, type CreateAppealInput, type HandleAppealInput } from "@/shared/contract";

const { appeals, shops, users } = schema;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINE_LIMIT = 50;
const ADMIN_LIMIT = 200;

const columns = {
  id: appeals.id,
  scope: appeals.scope,
  shopId: appeals.shopId,
  shopName: sql<string | null>`${shops.name}`.as("shop_name"),
  kind: appeals.kind,
  body: appeals.body,
  status: appeals.status,
  reply: appeals.reply,
  handledAt: appeals.handledAt,
  createdAt: appeals.createdAt,
};

export async function listMyAppeals(db: Database, userId: string): Promise<Appeal[]> {
  return db.select(columns).from(appeals).leftJoin(shops, eq(shops.id, appeals.shopId)).where(eq(appeals.userId, userId)).orderBy(desc(appeals.id)).limit(MINE_LIMIT);
}

export async function createAppeal(db: Database, userId: string, input: CreateAppealInput): Promise<Appeal[]> {
  await requireSignedIn(db, userId, "Murojaat yuborish");
  let shopName = "";
  if (input.shopId) {
    const shop = await db.query.shops.findFirst({ where: and(eq(shops.id, input.shopId), ne(shops.status, "deleted")), columns: { name: true, status: true } });
    if (!shop || shop.status === "pending") throw notFound("Do‘kon topilmadi.");
    shopName = shop.name;
  }
  const now = Date.now();
  const [today] = await db
    .select({ n: sql<number>`count(*)` })
    .from(appeals)
    .where(and(eq(appeals.userId, userId), gte(appeals.createdAt, new Date(now - DAY_MS).toISOString())));
  if (Number(today?.n ?? 0) >= APPEAL_LIMITS.perDay) throw new ApiException("rate_limited", `Bir kunda ${APPEAL_LIMITS.perDay} tagacha murojaat yuboriladi. Ertaga davom eting.`, 429);
  await db.insert(appeals).values({ ...input, userId, createdAt: new Date(now).toISOString() });

  const about = shopName ? `«${shopName}» do‘koni haqida` : "Bir Ilm sayti haqida";
  const subject = `${APPEAL_KIND_LABELS[input.kind]}: ${about}`;
  // Xabar ketmasa ham murojaat saqlangan: adminga panelda ko'rinadi.
  void siteAdminIds(db).then((ids) => notifyUsers(db, ids, `📨 ${subject}\n\n${input.body}`, subject)).catch(() => undefined);
  return listMyAppeals(db, userId);
}

export async function listAdminAppeals(db: Database, scope: AppealScope, status: AppealStatus): Promise<AdminAppeals> {
  const sender = alias(users, "sender");
  const handler = alias(users, "handler");
  const [items, counts] = await Promise.all([
    db
      .select({
        ...columns,
        userId: appeals.userId,
        userName: sql<string>`${sender.name}`.as("user_name"),
        username: sender.username,
        handledByName: sql<string | null>`${handler.name}`.as("handler_name"),
      })
      .from(appeals)
      .innerJoin(sender, eq(sender.id, appeals.userId))
      .leftJoin(shops, eq(shops.id, appeals.shopId))
      .leftJoin(handler, eq(handler.id, appeals.handledBy))
      .where(and(eq(appeals.scope, scope), eq(appeals.status, status)))
      .orderBy(desc(status === "new" ? appeals.id : appeals.handledAt))
      .limit(ADMIN_LIMIT),
    db.select({ status: appeals.status, n: sql<number>`count(*)` }).from(appeals).where(eq(appeals.scope, scope)).groupBy(appeals.status),
  ]);
  const count = (key: AppealStatus) => Number(counts.find((row) => row.status === key)?.n ?? 0);
  return { items, counts: { new: count("new"), closed: count("closed") } };
}

/** Javob berib yopish, javobsiz yopish yoki qayta ochish. Yangi javob yuboruvchining qo'ng'iroqchasida chiqadi. */
export async function handleAppeal(db: Database, adminId: string, id: number, input: HandleAppealInput): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) throw badRequest("Murojaat ko‘rsatilmagan.");
  const row = await db.query.appeals.findFirst({ where: eq(appeals.id, id), columns: { reply: true, replySeen: true } });
  if (!row) throw notFound("Murojaat topilmadi.");
  await db
    .update(appeals)
    .set(input.status === "new"
      ? { status: "new", handledBy: null, handledAt: null }
      : { status: "closed", reply: input.reply || row.reply, replySeen: input.reply ? false : row.replySeen, handledBy: adminId, handledAt: new Date().toISOString() })
    .where(eq(appeals.id, id));
}
