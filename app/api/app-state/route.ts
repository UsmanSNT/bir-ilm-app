import { env } from "cloudflare:workers";
// Eski (v1 dan oldingi) izohlar va jarayon bitta "haftalik kitob" kaliti ostida saqlanadi.
const activeBookId = "atomic-habits";
import { resolveIdentity, sessionCookie, type Identity } from "@/server/auth/identity";
import { corsHeaders, isAllowedOrigin, parseAllowedOrigins, preflightResponse } from "@/server/http/cors";

export const runtime = "edge";

function corsContext(request: Request) {
  return {
    origin: request.headers.get("origin"),
    selfOrigin: new URL(request.url).origin,
    allowed: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
  };
}

/**
 * Javobga CORS sarlavhalarini qo'shadi.
 *
 * Native qobiq (`capacitor://localhost`) serverning o'z origini emas,
 * shuning uchun bu sarlavhalarsiz brauzer qatlami javobni bloklaydi.
 */
function withCors(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of corsHeaders(corsContext(request))) {
    headers.set(key, value);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Native ilovalar uchun CORS preflight. */
export function OPTIONS(request: Request) {
  return preflightResponse(corsContext(request));
}

type ActivityPayload = {
  score?: number;
  streak?: number;
  activeDays?: number;
  comments?: number;
  books?: number;
  pages?: number;
};

type AppStatePayload = {
  type?: "comment" | "progress" | "profile" | "note";
  /** «Muhim fikr» — shaxsiy eslatma; faqat egasiga qaytadi. */
  note?: string;
  userId?: string;
  name?: string;
  text?: string;
  page?: number;
  total?: number;
  activity?: ActivityPayload;
};

type CommentRow = {
  id: number;
  name: string;
  text: string;
  demo: number;
  createdAt: string;
};

type LeaderboardRow = {
  id: string;
  name: string;
  pages: number;
  books: number;
  comments: number;
  streak: number;
  score: number;
};

function emptyPayload(mode: "local" | "seed") {
  return { mode, activeBookId, comments: [], leaderboard: [], note: "" };
}

function cleanText(value: unknown, fallback: string, limit: number) {
  if (typeof value !== "string") return fallback;
  const cleaned = value.trim().replace(/\s+/g, " ");
  return (cleaned || fallback).slice(0, limit);
}

function boundedInt(value: unknown, fallback: number, min: number, max: number) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

async function upsertActivity(
  db: D1Database,
  userId: string,
  name: string,
  activity: ActivityPayload | undefined,
) {
  const score = boundedInt(activity?.score, 0, 0, 1_000_000);
  const streak = boundedInt(activity?.streak, 0, 0, 10_000);
  const activeDays = boundedInt(activity?.activeDays, 0, 0, 10_000);
  const comments = boundedInt(activity?.comments, 0, 0, 100_000);
  const booksFinished = boundedInt(activity?.books, 0, 0, 10_000);
  const pages = boundedInt(activity?.pages, 0, 0, 1_000_000);

  await db
    .prepare(
      `INSERT INTO user_activity (
         user_id, display_name, score, streak, active_days,
         comments_count, books_finished, pages_read, last_active_date, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET
         display_name = excluded.display_name,
         score = max(user_activity.score, excluded.score),
         streak = max(user_activity.streak, excluded.streak),
         active_days = max(user_activity.active_days, excluded.active_days),
         comments_count = max(user_activity.comments_count, excluded.comments_count),
         books_finished = max(user_activity.books_finished, excluded.books_finished),
         pages_read = max(user_activity.pages_read, excluded.pages_read),
         last_active_date = excluded.last_active_date,
         updated_at = CURRENT_TIMESTAMP`,
    )
    .bind(
      userId,
      name,
      score,
      streak,
      activeDays,
      comments,
      booksFinished,
      pages,
      todayKey(),
    )
    .run();
}

async function handleGet(userId: string): Promise<Response> {
  const db = env.DB;
  if (!db) return Response.json(emptyPayload("local"));

  try {
    const commentRows = await db
      .prepare(
        `SELECT
           id,
           user_name AS name,
           body AS text,
           demo,
           created_at AS createdAt
         FROM comments
         WHERE book_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 60`,
      )
      .bind(activeBookId)
      .all<CommentRow>();

    const activityRows = await db
      .prepare(
        `SELECT
           user_id AS id,
           display_name AS name,
           pages_read AS pages,
           books_finished AS books,
           comments_count AS comments,
           streak,
           score
         FROM user_activity
         ORDER BY score DESC, streak DESC, pages_read DESC
         LIMIT 20`,
      )
      .all<LeaderboardRow>();

    const comments = (commentRows.results ?? [])
      .map((row) => ({
        id: row.id,
        name: row.name,
        text: row.text,
        demo: Boolean(row.demo),
        createdAt: row.createdAt,
      }))
      .reverse();

    const leaderboard = (activityRows.results ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      pages: row.pages,
      books: row.books,
      comments: row.comments,
      streak: row.streak,
      score: row.score,
      trend: "server",
    }));

    const noteRow = await db
      .prepare("SELECT note FROM user_notes WHERE user_id = ?")
      .bind(userId)
      .first<{ note: string }>();

    return Response.json({
      mode: "server",
      activeBookId,
      comments: comments.filter((comment) => !comment.demo),
      leaderboard,
      note: noteRow?.note ?? "",
    });
  } catch {
    return Response.json(emptyPayload("seed"));
  }
}

async function handlePost(request: Request, identity: Identity): Promise<Response> {
  if (!isAllowedOrigin(corsContext(request))) {
    return Response.json({ error: "So'rov rad etildi." }, { status: 403 });
  }
  const db = env.DB;
  if (!db) {
    return Response.json(
      { error: "D1 bazasi hali ulanmagan. Ma'lumot qurilmada saqlanadi." },
      { status: 503 },
    );
  }

  let payload: AppStatePayload;
  try {
    payload = (await request.json()) as AppStatePayload;
  } catch {
    return Response.json({ error: "JSON noto'g'ri." }, { status: 400 });
  }

  const type = payload.type;
  // Foydalanuvchi faqat serverda token/cookie'dan aniqlanadi — so'rovdagi userId'ga ishonilmaydi.
  const userId = identity.userId;

  try {
    await db.prepare("INSERT OR IGNORE INTO users (id, name) VALUES (?, 'Kitobxon')").bind(userId).run();
    const name = (await db.prepare("SELECT name FROM users WHERE id=?").bind(userId).first<{ name: string }>())?.name ?? "Kitobxon";

    if (type === "comment") {
      const text = cleanText(payload.text, "", 2000);
      if (!text) {
        return Response.json({ error: "Izoh matni kerak." }, { status: 400 });
      }

      // Izoh faqat mavjud kitobga yoziladi (yetim izoh qolmasin; baza FK ham shuni talab qiladi).
      const book = await db.prepare("SELECT id FROM books WHERE id=?").bind(activeBookId).first<{ id: string }>();
      if (!book) {
        return Response.json({ error: "Kitob topilmadi." }, { status: 404 });
      }

      const result = await db
        .prepare(
          `INSERT INTO comments (book_id, user_id, user_name, body)
           VALUES (?, ?, ?, ?)`,
        )
        .bind(book.id, userId, name, text)
        .run();

      await upsertActivity(db, userId, name, payload.activity);

      return Response.json(
        {
          comment: {
            id: Number(result.meta?.last_row_id ?? Date.now()),
            name,
            text,
            demo: false,
            createdAt: new Date().toISOString(),
          },
        },
        { status: 201 },
      );
    }

    if (type === "progress") {
      const total = boundedInt(payload.total, 320, 1, 5000);
      const page = boundedInt(payload.page, 0, 0, total);

      await db
        .prepare(
          `INSERT INTO reading_progress (user_id, book_id, page, total, updated_at)
           VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(user_id, book_id) DO UPDATE SET
             page = excluded.page,
             total = excluded.total,
             updated_at = CURRENT_TIMESTAMP`,
        )
        .bind(userId, activeBookId, page, total)
        .run();

      await upsertActivity(db, userId, name, payload.activity);
      return Response.json({ progress: { page, total } });
    }

    if (type === "profile") {
      await upsertActivity(db, userId, name, payload.activity);
      return Response.json({ profile: { userId, name } });
    }

    if (type === "note") {
      // Eslatma — 5000 belgigacha; satr uzilishlari saqlanadi (cleanText ularni bo'shliqqa aylantirardi).
      const note = typeof payload.note === "string" ? payload.note.trim().slice(0, 5000) : "";
      await db
        .prepare(
          `INSERT INTO user_notes (user_id, note, updated_at)
           VALUES (?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(user_id) DO UPDATE SET note = excluded.note, updated_at = CURRENT_TIMESTAMP`,
        )
        .bind(userId, note)
        .run();
      return Response.json({ note: { saved: true } });
    }

    return Response.json({ error: "Noma'lum amal." }, { status: 400 });
  } catch {
    return Response.json(
      { error: "Backend yozuvi saqlanmadi. Keyinroq qayta urinib ko'ring." },
      { status: 500 },
    );
  }
}

// Mavjud mantiq o'zgarmadi; eksport qilingan ishlovchilar unga faqat CORS
// sarlavhalarini qo'shadi, shunda ayni shu API native ilovadan ham chaqiriladi.
export async function GET(request: Request): Promise<Response> {
  // Eslatma faqat egasiga qaytadi, shuning uchun foydalanuvchi aniqlanadi (cookie yoki Bearer).
  const identity = await resolveIdentity(request);
  return withCors(request, await handleGet(identity.userId));
}

export async function POST(request: Request): Promise<Response> {
  const identity = await resolveIdentity(request);
  const response = withCors(request, await handlePost(request, identity));
  if (identity.isNew && identity.platform === "web") response.headers.append("Set-Cookie", sessionCookie(request, identity.token));
  return response;
}
