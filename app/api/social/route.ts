import { env } from "cloudflare:workers";
import type { ReadingPost, PostReply, Reader } from "@/app/social-types";
import { resolveIdentity, sessionCookie } from "@/server/auth/identity";
import { corsHeaders, isAllowedOrigin, parseAllowedOrigins, preflightResponse } from "@/server/http/cors";
import { canModerate, type UserRole } from "@/shared/contract/roles";
import { COMMUNITY_LIMITS, plainToDoc, readingMinutes, shortPostRange } from "@/shared/contract/community";
import { FEED_PAGE, HOT_POOL, parseOffset, rankHot, type HotCandidate } from "@/server/services/feed-rank";
import { tryGetDb } from "@/server/db/client";
import { isSignedIn } from "@/server/services/accounts";
import { ApiException } from "@/server/http/errors";
import { createCommunityPost, loadPostExtras, parseContent, parseDesign, removePost } from "@/server/services/community";
import { clearReplyNotifications } from "@/server/services/notifications";
import { createReply } from "@/server/services/social";
import { BLOCKED_MESSAGE, isBlockedBy } from "@/server/services/user-blocks";

export const runtime = "edge";

async function roleOf(db: D1Database, id: string): Promise<UserRole> {
  const row = await db.prepare("SELECT role FROM users WHERE id=?").bind(id).first<{ role: UserRole }>();
  return row?.role ?? "user";
}

function corsContext(request: Request) {
  return {
    origin: request.headers.get("origin"),
    selfOrigin: new URL(request.url).origin,
    allowed: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
  };
}

/**
 * Mehmonni tanib oladi.
 *
 * Identifikator tokendan serverda hisoblanadi — mijoz yuborgan `userId` ga
 * hech qachon ishonilmaydi. Token ikki yo'l bilan kelishi mumkin:
 * cookie (web) yoki `Authorization: Bearer` (Android / iOS). Ikkalasi ham
 * bir xil `reader_<sha256>` beradi, shuning uchun bir foydalanuvchi webda
 * ham, ilovada ham o'sha ma'lumotni ko'radi.
 */
async function identity(request: Request) {
  const resolved = await resolveIdentity(request);
  const headers = corsHeaders(corsContext(request));
  headers.set("Cache-Control", "no-store");

  // Cookie faqat brauzerga kerak; native mijoz tokenni o'zi saqlaydi.
  if (resolved.isNew && resolved.platform === "web") {
    headers.set("Set-Cookie", sessionCookie(request, resolved.token));
  }

  return { id: resolved.userId, headers };
}

type PostRow = Omit<ReadingPost, "replies" | "content" | "design" | "media" | "attachments" | "reactions" | "myReaction" | "readMinutes" | "truncated"> & { content: string | null; design: string | null };

/**
 * Formatlangan matn, rasm/video va reaksiyalarni qo'shadi. Lentada maqolaning
 * to'liq matni yuborilmaydi (faqat boshi) — u `?post=<id>` bilan alohida olinadi.
 */
async function decorate(rows: PostRow[], viewerId: string, full: boolean): Promise<Omit<ReadingPost, "replies">[]> {
  const orm = await tryGetDb();
  const extras = orm ? await loadPostExtras(orm, rows.map(r => r.id), viewerId) : null;
  return rows.map(row => {
    const truncated = !full && row.format === "article";
    const content = truncated ? null : parseContent(row.content);
    return {
      ...row,
      body: truncated && row.body.length > COMMUNITY_LIMITS.excerpt ? `${row.body.slice(0, COMMUNITY_LIMITS.excerpt).trimEnd()}…` : row.body,
      content,
      design: row.format === "card" ? parseDesign(row.design) : null,
      truncated,
      readMinutes: readingMinutes(row.body),
      media: extras?.media.get(row.id) ?? [],
      attachments: extras?.attachments.get(row.id) ?? [],
      reactions: extras?.reactions.get(row.id) ?? [],
      myReaction: extras?.mine.get(row.id) ?? null,
    };
  });
}

/** Native ilovalar uchun CORS preflight. */
export function OPTIONS(request: Request) {
  return preflightResponse(corsContext(request));
}

export async function GET(request: Request) {
  const { id, headers } = await identity(request);
  try {
    const db = env.DB;
    if (!db) throw Error("DB unavailable");
    const role = await roleOf(db, id);
    const moderator = canModerate(role);
    const query = new URL(request.url).searchParams;
    const scope = query.get("scope");
    const author = query.get("author");
    const before = query.get("before");
    const single = query.get("post");

    // Kitobxonlarni ism bo'yicha izlash (Instagram kabi): faqat faol kitobxonlar, o'zidan tashqari.
    const search = query.get("search");
    if (search !== null) {
      const term = search.trim().replace(/\s+/g, " ").slice(0, 40);
      if (term.length < 2) return Response.json({ readers: [] }, { headers });
      const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const found = (await db.prepare(
        "SELECT u.id, u.name, u.bio, u.avatar_url AS avatarUrl, u.role, (SELECT count(*) FROM reading_posts p WHERE p.user_id=u.id) AS posts, (SELECT count(*) FROM reader_follows f WHERE f.followed_id=u.id) AS followers FROM users u WHERE u.id LIKE 'reader_%' AND u.status='active' AND u.id<>? AND u.name LIKE ? ESCAPE '\\' AND (EXISTS (SELECT 1 FROM reading_posts x WHERE x.user_id=u.id) OR EXISTS (SELECT 1 FROM auth_accounts a WHERE a.user_id=u.id)) ORDER BY followers DESC, posts DESC, u.name LIMIT 20",
      ).bind(id, like).all<Reader>()).results;
      return Response.json({ readers: found }, { headers });
    }

    // «Barchasi»: e'lonlar alohida bo'limda, lentada esa ommabop tartib (yangilanganda qayta hisoblanadi).
    const mainFeed = (!scope || scope === "all") && !author && !single;
    const hot = mainFeed && query.get("sort") === "hot";
    // O'chirilgan hisoblarning postlari ko'rinmaydi (hisob tiklansa — qaytadi).
    const conditions = ["p.user_id NOT IN (SELECT id FROM users WHERE status='deleted')"];
    const args: string[] = [];
    if (scope === "following") { conditions.push("p.user_id IN (SELECT followed_id FROM reader_follows WHERE follower_id=?)"); args.push(id); }
    if (scope === "mine") { conditions.push("p.user_id=?"); args.push(id); }
    if (scope === "announcements") conditions.push("p.kind='announcement'");
    if (scope === "reported") {
      if (!moderator) return Response.json({ error: "Bu bo'lim faqat moderatorlar uchun." }, { status: 403, headers });
      conditions.push("EXISTS (SELECT 1 FROM post_reports r WHERE r.post_id=p.id)");
    }
    if (author) { conditions.push("p.user_id=?"); args.push(author); }
    if (before) { conditions.push("p.rowid < (SELECT rowid FROM reading_posts WHERE id=?)"); args.push(before); }
    // Bloklangan kitobxonlarning postlari ko'rinmaydi. Rasmiy e'lon va moderator ko'rigidagi postlar bundan mustasno.
    if (scope !== "reported") {
      conditions.push("(p.kind='announcement' OR p.user_id NOT IN (SELECT blocked_id FROM user_blocks WHERE user_id=?))");
      args.push(id);
    }
    if (single) {
      // Ilova qisqa havolani o'zi ochadi — bu yerga to'liq id yoki qisqa kod keladi.
      const range = shortPostRange(single);
      if (range) { conditions.push("p.id>=? AND p.id<?"); args.push(...range); }
      else { conditions.push("p.id=?"); args.push(single); }
    }
    if (mainFeed) conditions.push("COALESCE(p.kind,'')<>'announcement'");
    const reportsColumn = moderator ? "(SELECT count(*) FROM post_reports r WHERE r.post_id=p.id)" : "0";
    const postColumns = `p.id, p.user_id AS userId, u.name, u.avatar_url AS avatarUrl, u.role, p.book, p.body, p.kind, p.format, p.title, p.content, p.design, p.edited_at AS editedAt, p.created_at AS createdAt, ${reportsColumn} AS reports`;
    let rows: PostRow[];
    let hasMore: boolean;
    if (hot) {
      // Eng yangi HOT_POOL ta post ballanadi; sahifa `offset` bilan olinadi (mijoz takrorlarni id bo'yicha tashlaydi).
      const offset = parseOffset(query.get("offset"));
      const pool = (await db.prepare(`SELECT p.id, p.created_at AS createdAt, (SELECT count(*) FROM post_reactions x WHERE x.post_id=p.id) AS likes, (SELECT count(*) FROM post_replies x WHERE x.post_id=p.id) AS comments, (SELECT count(*) FROM post_views x WHERE x.post_id=p.id) AS views FROM reading_posts p WHERE ${conditions.join(" AND ")} ORDER BY p.rowid DESC LIMIT ${HOT_POOL}`).bind(...args).all<HotCandidate>()).results;
      const ranked = rankHot(pool, Date.now());
      const pageIds = ranked.slice(offset, offset + FEED_PAGE).map((r) => r.id);
      hasMore = offset + FEED_PAGE < ranked.length;
      const order = new Map(pageIds.map((pid, i) => [pid, i]));
      rows = pageIds.length
        ? (await db.prepare(`SELECT ${postColumns} FROM reading_posts p JOIN users u ON u.id=p.user_id WHERE p.id IN (${pageIds.map(() => "?").join(",")})`).bind(...pageIds).all<PostRow>()).results
          .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
        : [];
    } else {
      rows = (await db.prepare(`SELECT ${postColumns} FROM reading_posts p JOIN users u ON u.id=p.user_id WHERE ${conditions.join(" AND ")} ORDER BY p.rowid DESC LIMIT ${FEED_PAGE}`).bind(...args).all<PostRow>()).results;
      hasMore = rows.length === FEED_PAGE;
    }
    const posts = await decorate(rows, id, Boolean(single));
    const replies: PostReply[] = [];
    if (posts.length) {
      const result = await db.prepare(`SELECT r.id, r.post_id AS postId, r.user_id AS userId, u.name, u.avatar_url AS avatarUrl, u.role, r.body, r.created_at AS createdAt, r.parent_id AS parentId, pu.name AS parentName FROM post_replies r JOIN users u ON u.id=r.user_id LEFT JOIN post_replies pr ON pr.id=r.parent_id LEFT JOIN users pu ON pu.id=pr.user_id WHERE u.status<>'deleted' AND r.user_id NOT IN (SELECT blocked_id FROM user_blocks WHERE user_id=?) AND r.post_id IN (${posts.map(() => "?").join(",")}) ORDER BY r.rowid ASC`).bind(scope === "reported" ? "" : id, ...posts.map(p => p.id)).all<PostReply>();
      replies.push(...result.results);
    }
    const profileQuery = "SELECT u.id, u.name, u.bio, u.avatar_url AS avatarUrl, u.role, (SELECT count(*) FROM reading_posts p WHERE p.user_id=u.id) AS posts, (SELECT count(*) FROM reader_follows f WHERE f.followed_id=u.id) AS followers FROM users u";
    // Faqat faol kitobxonlar: post yozgan yoki Google/Telegram bilan kirganlar (bo'sh mehmon akkauntlar emas).
    const readers = (await db.prepare(`${profileQuery} WHERE u.id LIKE 'reader_%' AND u.status='active' AND u.id NOT IN (SELECT blocked_id FROM user_blocks WHERE user_id=?) AND (EXISTS (SELECT 1 FROM reading_posts x WHERE x.user_id=u.id) OR EXISTS (SELECT 1 FROM auth_accounts a WHERE a.user_id=u.id)) ORDER BY posts DESC, u.created_at DESC LIMIT 100`).bind(id).all<Reader>()).results;
    const reportedPosts = moderator
      ? (await db.prepare("SELECT count(DISTINCT post_id) AS n FROM post_reports").first<{ n: number }>())?.n ?? 0
      : 0;
    const profile = await db.prepare(`${profileQuery} WHERE u.id=?`).bind(id).first<Reader>();
    const orm = await tryGetDb();
    const signedIn = orm ? await isSignedIn(orm, id) : false;
    const authorProfile = author ? await db.prepare(`${profileQuery} WHERE u.id=? AND u.status<>'deleted'`).bind(author).first<Reader>() : null;
    const following = (await db.prepare("SELECT followed_id AS id FROM reader_follows WHERE follower_id=?").bind(id).all<{id: string}>()).results.map(r => r.id);
    const followers = await db.prepare("SELECT count(*) AS total FROM reader_follows WHERE followed_id=?").bind(id).first<{total: number}>();
    const focus = await db.prepare("SELECT COALESCE(sum(minutes),0) AS minutes, count(*) AS sessions FROM focus_sessions WHERE user_id=?").bind(id).first<{minutes: number; sessions: number}>();
    return Response.json({ userId: id, role, signedIn, profile, authorProfile, posts: posts.map(p => ({ ...p, replies: replies.filter(r => r.postId === p.id) })), readers, following, followers: followers?.total ?? 0, focusMinutes: focus?.minutes ?? 0, sessions: focus?.sessions ?? 0, reportedPosts, hasMore }, { headers });
  } catch {
    return Response.json({ error: "Lenta yuklanmadi. Qayta urinib ko'ring." }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  // CSRF: begona sayt cookie bilan yozuv qila olmasin. Native qobiqlarning
  // originlari (capacitor://localhost va h.k.) ruxsat etilgan ro'yxatda.
  if (!isAllowedOrigin(corsContext(request))) {
    return Response.json({ error: "So'rov rad etildi." }, { status: 403 });
  }
  const { id, headers } = await identity(request);
  let payload: Record<string, unknown>;
  try {
    const raw: unknown = await request.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error();
    payload = raw as Record<string, unknown>;
  } catch { return Response.json({ error: "So'rov noto'g'ri." }, { status: 400, headers }); }
  const value = (key: string, max: number) => typeof payload[key] === "string" ? (payload[key] as string).trim().slice(0, max) : "";
  const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
  const orm = async () => { const db = await tryGetDb(); if (!db) throw Error("DB unavailable"); return db; };
  try {
    const db = env.DB;
    if (!db) throw Error("DB unavailable");
    // Ko'rishlar: lentada ko'ringan postlar. Mehmon uchun bo'sh akkaunt yaratilmasin — users'ga yozishdan oldin.
    // Har ko'ruvchi postni bir marta hisoblanadi; o'z posti hisoblanmaydi; bitta so'rovda ko'pi bilan 30 ta.
    if (payload.type === "views") {
      const ids = Array.isArray(payload.ids)
        ? [...new Set(payload.ids.filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(x)))].slice(0, 30)
        : [];
      if (ids.length) {
        await db.prepare(`INSERT OR IGNORE INTO post_views (post_id, viewer_id) SELECT p.id, ? FROM reading_posts p WHERE p.id IN (${ids.map(() => "?").join(",")}) AND p.user_id<>?`).bind(id, ...ids, id).run();
      }
      return Response.json({ ok: true }, { headers });
    }
    // Sahifa ochilganda yuboriladigan standart ism ("Kitobxon") hech narsani o'zgartirmaydi —
    // bunday so'rov uchun bo'sh akkaunt yaratmaymiz.
    const profileName = value("name", 40);
    if (payload.type === "profile" && payload.bio === undefined && (!profileName || profileName === "Kitobxon")) {
      return Response.json({ ok: true }, { headers });
    }
    await db.prepare("INSERT OR IGNORE INTO users (id, name) VALUES (?, 'Kitobxon')").bind(id).run();
    const moderator = canModerate(await roleOf(db, id));
    switch (payload.type) {
      case "profile": {
        // Ism faqat aniq o'zgartirilganda yangilanadi: brauzerdagi standart "Kitobxon"
        // Google/Telegram'dan kelgan haqiqiy ismni bosib ketmasin.
        if (profileName && profileName !== "Kitobxon") {
          await db.prepare("UPDATE users SET name=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(profileName, id).run();
        }
        if (payload.bio !== undefined) {
          if (typeof payload.bio !== "string" || payload.bio.length > 300) return fail("O'zingiz haqingizda 300 belgigacha yozing.");
          await db.prepare("UPDATE users SET bio=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(payload.bio.trim(), id).run();
        }
        break;
      }
      case "post": {
        // Eski oddiy matnli shakl (eski ilova versiyalari). Yangi UI /api/v1/community/posts ga yozadi.
        const book = value("book", 160), body = value("body", COMMUNITY_LIMITS.postText);
        const kind = payload.kind === "announcement" ? "announcement" : "post";
        if (!body) return fail("Fikringizni yozing.");
        await createCommunityPost(await orm(), id, {
          format: "post",
          kind,
          title: kind === "announcement" ? book : "",
          book: kind === "announcement" ? "" : book,
          content: plainToDoc(body),
          attachments: [],
          design: null,
        });
        break;
      }
      case "report": {
        const postId = value("postId", 64);
        const post = await db.prepare("SELECT user_id AS userId FROM reading_posts WHERE id=?").bind(postId).first<{ userId: string }>();
        if (!post) return fail("Post topilmadi.", 404);
        if (post.userId === id) return fail("O'z postingizga shikoyat qilib bo'lmaydi.");
        await db.prepare("INSERT OR IGNORE INTO post_reports (post_id,user_id,reason) VALUES (?,?,?)").bind(postId, id, value("reason", 300)).run();
        break;
      }
      case "dismissReports": {
        if (!moderator) return fail("Bu amal faqat moderatorlar uchun.", 403);
        await db.prepare("DELETE FROM post_reports WHERE post_id=?").bind(value("postId", 64)).run();
        break;
      }
      case "deleteReply": {
        const replyId = value("replyId", 64);
        const reply = await db.prepare("SELECT user_id AS userId FROM post_replies WHERE id=?").bind(replyId).first<{ userId: string }>();
        // Muallif o'z izohini, moderator esa istalgan izohni o'chiradi; unga oid bildirishnomalar ham o'chadi.
        if (reply && (moderator || reply.userId === id)) {
          await db.prepare("DELETE FROM post_replies WHERE id=?").bind(replyId).run();
          await clearReplyNotifications(await orm(), [replyId]);
        }
        break;
      }
      case "reply": {
        // v1 bilan bir xil yo'l: ro'yxatdan o'tganlik, post/izoh tekshiruvi va bildirishnoma shu yerda.
        const postId = value("postId", 64), body = value("body", 1000), parentId = value("parentId", 64);
        if (!body) return fail("Izohni yozing.");
        await createReply(await orm(), id, postId, { body, parentId: parentId || undefined });
        break;
      }
      case "follow": {
        const target = value("target", 80);
        if (target === id || typeof payload.follow !== "boolean") return fail("Obuna noto'g'ri.");
        if (!await db.prepare("SELECT id FROM users WHERE id=? AND id LIKE 'reader_%'").bind(target).first()) return fail("Kitobxon topilmadi.", 404);
        if (payload.follow && await isBlockedBy(await orm(), target, id)) return fail(BLOCKED_MESSAGE, 403);
        await db.prepare(payload.follow ? "INSERT OR IGNORE INTO reader_follows (follower_id,followed_id) VALUES (?,?)" : "DELETE FROM reader_follows WHERE follower_id=? AND followed_id=?").bind(id, target).run();
        break;
      }
      case "delete": {
        const postId = value("postId", 64);
        // Muallif o'z postini, admin/moderator esa istalgan postni o'chiradi.
        const post = await db.prepare("SELECT user_id AS userId FROM reading_posts WHERE id=?").bind(postId).first<{ userId: string }>();
        if (post && (moderator || post.userId === id)) await removePost(await orm(), postId);
        break;
      }
      case "focus": {
        const minutes = payload.minutes;
        const sessionId = value("sessionId", 36);
        if (typeof minutes !== "number" || ![15,25,45,60].includes(minutes) || !/^[a-f0-9-]{36}$/.test(sessionId)) return fail("Seans noto'g'ri.");
        await db.prepare("INSERT OR IGNORE INTO focus_sessions (id,user_id,minutes) VALUES (?,?,?)").bind(sessionId, id, minutes).run();
        break;
      }
      default: return fail("Noma'lum amal.");
    }
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    if (error instanceof ApiException) return Response.json({ error: error.message, code: error.code }, { status: error.status, headers });
    return fail("Saqlanmadi. Qayta urinib ko'ring.", 503);
  }
}
