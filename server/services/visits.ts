/**
 * Tashriflar hisobi. Har bir kirish alohida yoziladi: 30 daqiqadan uzoq tanaffusdan keyin o'sha qurilma ham
 * yangi tashrif. Qurilma brauzerdagi tasodifiy ID bilan taniladi, IP manzil saqlanmaydi.
 */
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException } from "@/server/http/errors";
import { VISIT_IDLE_MS, type ClientPlatform, type RecordVisitInput, type VisitPeriod, type VisitShare, type VisitStats, type VisitTotals } from "@/shared/contract";
import { isSignedIn } from "./accounts";

const { siteViews, siteVisits, users } = schema;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Kunlar Koreya vaqti bo'yicha (do'kon bilan bir xil); yozgi vaqt yo'q, shuning uchun siljish doimiy. */
const TZ_OFFSET_MS = 9 * HOUR_MS;
const PERIOD_DAYS: Record<VisitPeriod, number> = { today: 1, week: 7, month: 30, quarter: 90 };
/** Bo'limlar tafsiloti shuncha saqlanadi; tashrif qatorlari qoladi. */
const VIEWS_KEPT_MS = 365 * DAY_MS;

// ── Yozish ──────────────────────────────────────────────────────────

/** Bitta IP dan daqiqasiga (umumiy Wi-Fi ortidagi ko'p odamga ham yetadi). */
const MAX_PER_MINUTE = 300;
let windowStart = 0;
let perIp = new Map<string, number>();

export function limitVisits(ip: string, now = Date.now()): void {
  if (now - windowStart >= 60_000) {
    windowStart = now;
    perIp = new Map();
  }
  const count = (perIp.get(ip) ?? 0) + 1;
  perIp.set(ip, count);
  if (count > MAX_PER_MINUTE) throw new ApiException("rate_limited", "So‘rovlar juda ko‘p.", 429);
}

const BOT = /bot\b|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|wget|python|axios|node-fetch/i;

export function parseUserAgent(ua: string): { bot: boolean; device: "mobile" | "tablet" | "desktop"; browser: string; os: string } {
  const tablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const mobile = /Mobi|iPhone|iPod|Android/i.test(ua);
  const os = /iPhone|iPad|iPod/i.test(ua) ? "iOS"
    : /Android/i.test(ua) ? "Android"
      : /Windows/i.test(ua) ? "Windows"
        : /Mac OS X|Macintosh/i.test(ua) ? "macOS"
          : /CrOS/i.test(ua) ? "ChromeOS"
            : /Linux/i.test(ua) ? "Linux" : "Boshqa";
  // Tartib muhim: Edge, Opera, Samsung va ilova ichidagi brauzerlar o'zini Chrome yoki Safari deb ham yozadi.
  const browser = /Telegram/i.test(ua) ? "Telegram"
    : /Instagram/i.test(ua) ? "Instagram"
      : /FBAN|FBAV/i.test(ua) ? "Facebook"
        : /KAKAOTALK/i.test(ua) ? "KakaoTalk"
          : /Edg(e|A|iOS)?\//i.test(ua) ? "Edge"
            : /OPR\/|Opera/i.test(ua) ? "Opera"
              : /YaBrowser/i.test(ua) ? "Yandex"
                : /SamsungBrowser/i.test(ua) ? "Samsung Internet"
                  : /Firefox|FxiOS/i.test(ua) ? "Firefox"
                    : /Chrome|CriOS/i.test(ua) ? "Chrome"
                      : /Safari/i.test(ua) ? "Safari" : "Boshqa";
  return { bot: !ua || BOT.test(ua), device: tablet ? "tablet" : mobile ? "mobile" : "desktop", browser, os };
}

/** Havola manbasi: faqat domen; o'z saytimiz va noto'g'ri manzil — bo'sh. */
export function referrerHost(referrer: string, selfHost: string): string {
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    return !host || host === selfHost.replace(/^www\./, "") || host === "localhost" ? "" : host.slice(0, 100);
  } catch {
    return "";
  }
}

type VisitContext = { userId: string; platform: ClientPlatform; userAgent: string; host: string };

/** Bo'lim ochildi. Botlar hisoblanmaydi (false). */
export async function recordVisit(db: Database, input: RecordVisitInput, ctx: VisitContext, now = new Date()): Promise<boolean> {
  const agent = parseUserAgent(ctx.userAgent);
  if (agent.bot) return false;
  const stamp = now.toISOString();
  const signedInId = (await isSignedIn(db, ctx.userId)) ? ctx.userId : null;
  const [last] = await db
    .select({ id: siteVisits.id, userId: siteVisits.userId })
    .from(siteVisits)
    .where(and(eq(siteVisits.visitorId, input.visitorId), gte(siteVisits.lastAt, new Date(now.getTime() - VISIT_IDLE_MS).toISOString())))
    .orderBy(desc(siteVisits.lastAt))
    .limit(1);

  let visitId = last?.id;
  // Bitta qurilmada boshqa hisobga o'tilsa — bu yangi tashrif (oldingi foydalanuvchiniki o'zgarmaydi).
  if (last && (!last.userId || !signedInId || last.userId === signedInId)) {
    await db
      .update(siteVisits)
      .set({ lastAt: stamp, views: sql`${siteVisits.views} + 1`, userId: last.userId ?? signedInId })
      .where(eq(siteVisits.id, last.id));
  } else {
    const [created] = await db
      .insert(siteVisits)
      .values({
        visitorId: input.visitorId,
        userId: signedInId,
        startedAt: stamp,
        lastAt: stamp,
        platform: ctx.platform,
        device: agent.device,
        browser: ctx.platform === "web" ? agent.browser : "Bir Ilm ilovasi",
        os: agent.os,
        source: referrerHost(input.referrer, ctx.host),
      })
      .returning({ id: siteVisits.id });
    visitId = created.id;
    await db.delete(siteViews).where(lt(siteViews.createdAt, new Date(now.getTime() - VIEWS_KEPT_MS).toISOString()));
  }
  await db.insert(siteViews).values({ visitId: visitId!, section: input.section, createdAt: stamp });
  return true;
}

// ── Statistika ──────────────────────────────────────────────────────

/** Koreya vaqti bilan shu kunning boshi (UTC millisoniya). */
const dayStart = (ms: number) => Math.floor((ms + TZ_OFFSET_MS) / DAY_MS) * DAY_MS - TZ_OFFSET_MS;
const localIso = (ms: number) => new Date(ms + TZ_OFFSET_MS).toISOString();

async function totals(db: Database, from: string, to: string): Promise<VisitTotals> {
  const [row] = await db.all<Record<keyof VisitTotals, number>>(sql`
    select count(*) as visits,
      count(distinct visitor_id) as visitors,
      coalesce(sum(views), 0) as views,
      count(distinct case when not exists (
        select 1 from site_visits p where p.visitor_id = v.visitor_id and p.started_at < ${from}
      ) then visitor_id end) as newVisitors,
      coalesce(sum(case when user_id is not null then 1 else 0 end), 0) as signedIn
    from site_visits v
    where started_at >= ${from} and started_at < ${to}
  `);
  return { visits: Number(row.visits), visitors: Number(row.visitors), views: Number(row.views), newVisitors: Number(row.newVisitors), signedIn: Number(row.signedIn) };
}

export async function visitStats(db: Database, period: VisitPeriod, now = new Date()): Promise<VisitStats> {
  const days = PERIOD_DAYS[period];
  const startMs = dayStart(now.getTime()) - (days - 1) * DAY_MS;
  const from = new Date(startMs).toISOString();
  const to = new Date(now.getTime() + 1).toISOString();
  // Oldingi davr hozirgisining o'tgan qismi bilan teng uzunlikda: «bugun soat 10 gacha» «kecha soat 10 gacha» bilan solishtiriladi.
  const previousFrom = new Date(startMs - days * DAY_MS).toISOString();
  const previousTo = new Date(now.getTime() + 1 - days * DAY_MS).toISOString();

  const hourly = period === "today";
  const bucket = sql.raw(`strftime('${hourly ? "%H" : "%Y-%m-%d"}', started_at, '+9 hours')`);
  const share = (column: "source" | "device" | "browser" | "os", limit = 8) =>
    db.all<VisitShare>(sql`
      select ${sql.raw(column)} as key, count(*) as count from site_visits
      where started_at >= ${from} and started_at < ${to}
      group by 1 order by 2 desc, 1 limit ${limit}
    `);

  const [current, previous, buckets, sections, sources, devices, browsers, systems, recent, active] = await Promise.all([
    totals(db, from, to),
    totals(db, previousFrom, previousTo),
    db.all<{ key: string; visits: number; visitors: number }>(sql`
      select ${bucket} as key, count(*) as visits, count(distinct visitor_id) as visitors
      from site_visits where started_at >= ${from} and started_at < ${to} group by 1
    `),
    db.all<VisitShare>(sql`
      select section as key, count(*) as count from site_views
      where created_at >= ${from} and created_at < ${to} group by 1 order by 2 desc, 1
    `),
    share("source", 10),
    share("device"),
    share("browser"),
    share("os"),
    db
      .select({
        id: siteVisits.id, name: users.name, startedAt: siteVisits.startedAt, views: siteVisits.views,
        device: siteVisits.device, browser: siteVisits.browser, os: siteVisits.os, source: siteVisits.source,
      })
      .from(siteVisits)
      .leftJoin(users, eq(users.id, siteVisits.userId))
      .orderBy(desc(siteVisits.startedAt))
      .limit(20),
    db
      .select({ n: sql<number>`count(distinct ${siteVisits.visitorId})` })
      .from(siteVisits)
      .where(gte(siteVisits.lastAt, new Date(now.getTime() - VISIT_IDLE_MS).toISOString())),
  ]);

  const byKey = new Map(buckets.map((row) => [row.key, row]));
  const keys = hourly
    ? Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"))
    : Array.from({ length: days }, (_, i) => localIso(startMs + i * DAY_MS).slice(0, 10));
  return {
    period,
    totals: current,
    previous,
    activeNow: Number(active[0]?.n ?? 0),
    series: keys.map((key) => ({ key, visits: Number(byKey.get(key)?.visits ?? 0), visitors: Number(byKey.get(key)?.visitors ?? 0) })),
    sections, sources, devices, browsers, systems, recent,
  };
}
