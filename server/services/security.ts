/** Xavfsizlik hodisalari: saqlash, adminlarga avtomatik xabar va panel uchun ro'yxat. */
import { and, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { badRequest } from "@/server/http/errors";
import { SECURITY_KIND_LABELS, SECURITY_SEVERITIES, SECURITY_SEVERITY_LABELS, type SecurityEvent, type SecurityKind, type SecurityOverview } from "@/shared/contract";
import { notifyUsers, siteAdminIds } from "./admin-alerts";
import { ANY_SOURCE, type Signal } from "./attack-detector";
import { canSendEmail, canSendTelegram } from "./notify";

const { authAccounts, securityEvents } = schema;

const HOUR_MS = 60 * 60 * 1000;
/** Shu oraliqdagi takror — yangi hodisa emas, oldingisining davomi. */
const MERGE_MS = HOUR_MS;
/** Davom etayotgan hujum haqida qayta eslatish. */
const REMIND_MS = 6 * HOUR_MS;
/** Hujumchi adminlarni xabar bilan ko'mib tashlamasin: soatiga ko'pi bilan. Qolgani panelda ko'rinadi. */
const MAX_ALERTS_PER_HOUR = 10;
const KEEP_MS = 180 * 24 * HOUR_MS;
const LIST_LIMIT = 100;

type Row = typeof securityEvents.$inferSelect;

export function alertText(event: Pick<Row, "kind" | "severity" | "ip" | "detail" | "hits">): string {
  return [
    `🚨 Bir Ilm: ${SECURITY_KIND_LABELS[event.kind as SecurityKind]}`,
    `Xavf darajasi: ${SECURITY_SEVERITY_LABELS[event.severity]}`,
    ...(event.ip === ANY_SOURCE ? [] : [`Manba IP: ${event.ip}`]),
    `Soni: ${event.hits}`,
    event.detail,
    "Batafsil: Boshqaruv paneli → Xavfsizlik",
  ].join("\n");
}

async function shouldAlert(db: Database, event: Row, escalated: boolean, now: number): Promise<boolean> {
  if (event.severity === "medium") return false;
  if (event.alertedAt && !escalated && now - Date.parse(event.alertedAt) < REMIND_MS) return false;
  const [recent] = await db
    .select({ n: sql<number>`count(*)` })
    .from(securityEvents)
    .where(gte(securityEvents.alertedAt, new Date(now - HOUR_MS).toISOString()));
  return Number(recent?.n ?? 0) < MAX_ALERTS_PER_HOUR;
}

/**
 * Signalni saqlaydi. Xabar kerak bo'lsa uni yuboradigan funksiya qaytadi (yuborish tarmoqni kutadi — chaqiruvchi
 * uni saqlash navbatidan tashqarida bajaradi).
 */
export async function recordSignal(db: Database, signal: Signal, now = Date.now()): Promise<(() => Promise<number>) | null> {
  const stamp = new Date(now).toISOString();
  const [open] = await db
    .select()
    .from(securityEvents)
    .where(and(
      eq(securityEvents.kind, signal.kind),
      eq(securityEvents.ip, signal.ip),
      isNull(securityEvents.resolvedAt),
      gte(securityEvents.lastAt, new Date(now - MERGE_MS).toISOString()),
    ))
    .orderBy(desc(securityEvents.id))
    .limit(1);

  const escalated = Boolean(open) && SECURITY_SEVERITIES.indexOf(signal.severity) > SECURITY_SEVERITIES.indexOf(open.severity);
  let event: Row;
  if (open) {
    [event] = await db
      .update(securityEvents)
      .set({
        hits: sql`${securityEvents.hits} + ${signal.hits}`,
        severity: escalated ? signal.severity : open.severity,
        detail: signal.detail,
        lastAt: stamp,
      })
      .where(eq(securityEvents.id, open.id))
      .returning();
  } else {
    await db.delete(securityEvents).where(lt(securityEvents.lastAt, new Date(now - KEEP_MS).toISOString()));
    [event] = await db.insert(securityEvents).values({ ...signal, firstAt: stamp, lastAt: stamp }).returning();
  }

  if (!(await shouldAlert(db, event, escalated, now))) return null;
  // Avval band qilinadi: yuborilayotgan paytda kelgan signal ikkinchi xabarni boshlamasin.
  await db.update(securityEvents).set({ alertedAt: stamp }).where(eq(securityEvents.id, event.id));
  return async () => {
    const sent = await notifyUsers(db, await siteAdminIds(db), alertText(event), `Bir Ilm xavfsizlik: ${SECURITY_KIND_LABELS[signal.kind]}`);
    // Hech kimga yetmadi: keyingi signalda qayta uriniladi.
    if (!sent) await db.update(securityEvents).set({ alertedAt: event.alertedAt }).where(eq(securityEvents.id, event.id));
    return sent;
  };
}

/** Kamida bitta faol adminga xabar yetadigan kanallar. */
async function alertChannels(db: Database): Promise<SecurityOverview["channels"]> {
  const admins = await siteAdminIds(db);
  const accounts = admins.length
    ? await db.select({ provider: authAccounts.provider, email: authAccounts.email }).from(authAccounts).where(inArray(authAccounts.userId, admins))
    : [];
  return {
    telegram: canSendTelegram() && accounts.some((a) => a.provider === "telegram"),
    email: canSendEmail() && accounts.some((a) => Boolean(a.email)),
  };
}

export async function securityOverview(db: Database): Promise<SecurityOverview> {
  const [rows, [open], channels] = await Promise.all([
    db.select().from(securityEvents).orderBy(sql`${securityEvents.resolvedAt} is not null`, desc(securityEvents.lastAt)).limit(LIST_LIMIT),
    db.select({ n: sql<number>`count(*)` }).from(securityEvents).where(isNull(securityEvents.resolvedAt)),
    alertChannels(db),
  ]);
  const events: SecurityEvent[] = rows.map((row) => ({
    id: row.id, kind: row.kind as SecurityKind, severity: row.severity, ip: row.ip, detail: row.detail, hits: row.hits,
    firstAt: row.firstAt, lastAt: row.lastAt, alertedAt: row.alertedAt, resolvedAt: row.resolvedAt,
  }));
  return { open: Number(open?.n ?? 0), events, channels };
}

/** Ko'rib chiqildi deb belgilash: bittasi yoki (`id` yo'q) hammasi. */
export async function resolveSecurityEvents(db: Database, actorId: string, id?: number): Promise<SecurityOverview> {
  await db
    .update(securityEvents)
    .set({ resolvedAt: new Date().toISOString(), resolvedBy: actorId })
    .where(and(isNull(securityEvents.resolvedAt), id === undefined ? undefined : eq(securityEvents.id, id)));
  return securityOverview(db);
}

/** Xabar yetib kelishini tekshirish: faqat so'ragan adminning o'ziga. */
export async function sendTestAlert(db: Database, adminId: string): Promise<number> {
  const sent = await notifyUsers(db, [adminId], "✅ Bir Ilm: sinov xabari. Hujum aniqlansa, ogohlantirish shu yerga keladi.", "Bir Ilm xavfsizlik: sinov xabari");
  if (!sent) throw badRequest("Xabar yuborilmadi. Hisobingizga Telegram ulangan va botga /start bosilgan bo‘lsin (yoki serverda email sozlansin).");
  return sent;
}
