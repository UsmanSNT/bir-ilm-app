/** Viktorinalar: ro'yxat, yaratish/tahrirlash/o'chirish, ommaga ochish va jonli xonalar (kirish kodi, natijalar). */
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, badRequest, forbidden, notFound } from "@/server/http/errors";
import { quizMinutes, quizScoreBounds, quizSessionState, quizSoloOpen, type Quiz, type UserRole, type QuizInput, type QuizJoin, type QuizRankRow, type QuizResultInput, type QuizResultsHistory, type QuizSession } from "@/shared/contract";
import { refreshUserActivity } from "./library";
import { removeQuizImage } from "./quiz-media";
import { getUserRole } from "./roles";

const { quizzes, quizQuestions, quizSessions, quizResults, books, users } = schema;

type Viewer = { userId: string; role: UserRole };

/**
 * Ichki hisob-kitob (natija, ball, qayta o'qish): ko'rinish qoidasi qo'llanmaydi, to'liq maydonlar kerak.
 * Bu viewer faqat serverning o'zida ishlatiladi; mijozga qaytariladigan ro'yxatlar foydalanuvchi viewer'i bilan hisoblanadi.
 */
const INTERNAL_VIEWER: Viewer = { userId: "", role: "admin" };

const newId = (prefix: string) =>
  `${prefix}_${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("")}`;

function parseChoices(raw: string): string[] {
  try {
    const value = JSON.parse(raw) as unknown;
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

async function viewerOf(db: Database, userId: string): Promise<Viewer> {
  return { userId, role: await getUserRole(db, userId) };
}

/**
 * Viktorinani boshqarish huquqi: admin — hammasini; moderator — faqat o'zi yaratganini.
 * Ro'yxat, tahrirlash, ommaga ochish, xona ochish/yopish va jonli xona boshlovchisi shu qoidaga bo'ysunadi.
 */
export function canManageQuizOf(role: UserRole, userId: string, createdBy: string): boolean {
  return role === "admin" || (role === "moderator" && createdBy === userId);
}

export async function requireQuizManager(db: Database, userId: string, quizId: string, message: string): Promise<void> {
  const quiz = await db.query.quizzes.findFirst({ where: eq(quizzes.id, quizId), columns: { createdBy: true } });
  if (!quiz) throw notFound("Viktorina topilmadi.");
  if (!canManageQuizOf(await getUserRole(db, userId), userId, quiz.createdBy)) throw forbidden(message);
}

/** Jonli xona (sessiya) bo'yicha boshqarish huquqi — WebSocket boshlovchisi shu orqali aniqlanadi. */
export async function canManageSession(db: Database, userId: string, sessionId: string): Promise<boolean> {
  const session = await db.query.quizSessions.findFirst({ where: eq(quizSessions.id, sessionId), columns: { quizId: true } });
  if (!session) return false;
  const quiz = await db.query.quizzes.findFirst({ where: eq(quizzes.id, session.quizId), columns: { createdBy: true } });
  if (!quiz) return false;
  return canManageQuizOf(await getUserRole(db, userId), userId, quiz.createdBy);
}

async function sessionsFor(db: Database, rows: Array<typeof quizzes.$inferSelect>, viewer: Viewer): Promise<Map<string, QuizSession[]>> {
  const map = new Map<string, QuizSession[]>();
  if (!rows.length) return map;
  const creators = new Map(rows.map((r) => [r.id, r.createdBy]));
  const sessionRows = await db
    .select()
    .from(quizSessions)
    .where(inArray(quizSessions.quizId, [...creators.keys()]))
    .orderBy(asc(quizSessions.startsAt));
  const sessionIds = sessionRows.map((r) => r.id);
  const counts = sessionIds.length
    ? await db
        .select({ sessionId: quizResults.sessionId, n: sql<number>`count(distinct ${quizResults.userId})` })
        .from(quizResults)
        .where(inArray(quizResults.sessionId, sessionIds))
        .groupBy(quizResults.sessionId)
    : [];
  const participants = new Map(counts.map((c) => [c.sessionId, Number(c.n)]));
  for (const r of sessionRows) {
    const list = map.get(r.quizId) ?? [];
    // Kirish kodi faqat viktorina boshqaruvchisiga: boshqa foydalanuvchi uni ro'yxatdan ko'ra olmasin.
    const manage = canManageQuizOf(viewer.role, viewer.userId, creators.get(r.quizId) ?? "");
    list.push({
      id: r.id,
      quizId: r.quizId,
      startsAt: r.startsAt,
      state: quizSessionState(r),
      endedAt: r.endedAt ?? null,
      startedAt: r.startedAt ?? null,
      finishedAt: r.finishedAt ?? null,
      code: manage ? r.code : null,
      participants: participants.get(r.id) ?? 0,
    });
    map.set(r.quizId, list);
  }
  return map;
}

/**
 * Eski «jamoaviy va yakka» viktorinalar (team_required = 0) uchun avvalgi qoida: jamoaviy o'yin tugagach yoki
 * belgilangan vaqtdan keyin yakka ochiladi. Yangi viktorinalar bu qoidaga bo'ysunmaydi.
 */
function legacySoloOpenOf(row: typeof quizzes.$inferSelect, sessions: QuizSession[], now: number): boolean {
  if (row.playMode !== "group_solo") return false;
  if (sessions.some((s) => s.finishedAt !== null || s.endedAt !== null)) return true;
  if (row.soloOpensAt) return now >= Date.parse(row.soloOpensAt);
  return sessions.length === 0;
}

async function withQuestions(db: Database, rows: Array<typeof quizzes.$inferSelect>, viewer: Viewer): Promise<Quiz[]> {
  if (!rows.length) return [];
  const sessions = await sessionsFor(db, rows, viewer);
  const questions = await db
    .select()
    .from(quizQuestions)
    .where(inArray(quizQuestions.quizId, rows.map((r) => r.id)))
    .orderBy(asc(quizQuestions.quizId), asc(quizQuestions.position));
  const now = Date.now();
  return rows.map((row) => {
    const manage = canManageQuizOf(viewer.role, viewer.userId, row.createdBy);
    const own = questions
      .filter((q) => q.quizId === row.id)
      .map((q) => ({ prompt: q.prompt, choices: parseChoices(q.choices), answer: q.answer }));
    const quizSessionsOf = sessions.get(row.id) ?? [];
    const teamDone = quizSessionsOf.some((s) => s.finishedAt !== null);
    const soloOpen = quizSoloOpen({
      teamRequired: row.teamRequired,
      legacySoloOpen: legacySoloOpenOf(row, quizSessionsOf, now),
      teamDone,
    });
    return {
      id: row.id,
      title: row.title,
      bookId: row.bookId,
      image: row.image ?? null,
      timeSeconds: row.timeSeconds,
      minutes: quizMinutes(own.length),
      questionCount: own.length,
      // Savollar faqat boshqaruvchiga, yoki ommaga ochiq va yakka yechish ochiq bo'lganda beriladi.
      // Jonli o'yin savollarni serverda o'qiydi, shuning uchun bunga muhtoj emas.
      questions: manage || (row.isPublic && soloOpen) ? own : [],
      isPublic: row.isPublic,
      teamDone,
      soloOpen,
      soloPossible: row.teamRequired || row.playMode === "group_solo",
      sessions: quizSessionsOf,
      canManage: manage,
      updatedAt: row.updatedAt,
    };
  });
}

/** Ommaga ochiq bo'lmagan viktorina faqat boshqaruvchiga va hozir ochiq xonasi bor bo'lsa (kod/havola orqali) ko'rinadi. */
function visibleTo(quiz: Quiz): boolean {
  return quiz.canManage === true || quiz.isPublic || quiz.sessions.some((s) => s.state !== "ended");
}

/**
 * Ro'yxat: admin — hammasi; moderator — ommaga ochiqlari va o'zinikilari; oddiy foydalanuvchi — faqat ommaga ochiqlari.
 * Ommaga ochilmagan viktorina ro'yxatda ko'rinmaydi.
 */
export async function listQuizzesFor(db: Database, userId: string): Promise<Quiz[]> {
  const viewer = await viewerOf(db, userId);
  const visibility =
    viewer.role === "admin"
      ? undefined
      : viewer.role === "moderator"
        ? or(eq(quizzes.isPublic, true), eq(quizzes.createdBy, userId))
        : eq(quizzes.isPublic, true);
  const rows = await db.select().from(quizzes).where(visibility).orderBy(asc(quizzes.createdAt));
  return withQuestions(db, rows, viewer);
}

/** Bitta viktorina (havola orqali). Ommaga ochiq bo'lmasa — faqat boshqaruvchi yoki ochiq xonasi bor bo'lsa. */
export async function getQuizFor(db: Database, userId: string, id: string): Promise<Quiz> {
  const row = await db.query.quizzes.findFirst({ where: eq(quizzes.id, id) });
  if (!row) throw notFound("Viktorina topilmadi.");
  const [quiz] = await withQuestions(db, [row], await viewerOf(db, userId));
  if (!visibleTo(quiz)) throw notFound("Viktorina topilmadi.");
  return quiz;
}

/** Ichki o'qish (yozuvdan keyingi javob va natija hisoblari uchun). Mijozga to'g'ridan-to'g'ri qaytarilmaydi. */
export async function getQuiz(db: Database, id: string): Promise<Quiz> {
  const row = await db.query.quizzes.findFirst({ where: eq(quizzes.id, id) });
  if (!row) throw notFound("Viktorina topilmadi.");
  return (await withQuestions(db, [row], INTERNAL_VIEWER))[0];
}

async function checkBook(db: Database, bookId: string | null) {
  if (!bookId) return;
  const book = await db.query.books.findFirst({ where: eq(books.id, bookId), columns: { id: true } });
  if (!book) throw badRequest("Tanlangan kitob topilmadi.");
}

function questionRows(quizId: string, input: QuizInput) {
  return input.questions.map((q, position) => ({
    id: newId("qq"),
    quizId,
    position,
    prompt: q.prompt,
    choices: JSON.stringify(q.choices),
    answer: q.answer,
  }));
}

/**
 * Yangi viktorina: ommaga yopiq va jamoaviy-birinchi (team_required = 1 — DB default). Ochilish vaqti yo'q.
 * Ommaga ochish alohida amal (`setQuizPublic`).
 */
export async function createQuiz(db: Database, userId: string, input: QuizInput): Promise<Quiz> {
  await checkBook(db, input.bookId);
  const id = newId("qz");
  await db.batch([
    db.insert(quizzes).values({ id, bookId: input.bookId, title: input.title, image: input.image, timeSeconds: input.timeSeconds, createdBy: userId }),
    db.insert(quizQuestions).values(questionRows(id, input)),
  ]);
  return getQuiz(db, id);
}

/** Savollar to'liq almashtiriladi (yagona amal): tartib va to'g'ri javoblar har doim formadagidek bo'ladi. Ommaga ochiqlik o'zgarmaydi. */
export async function updateQuiz(db: Database, id: string, input: QuizInput): Promise<Quiz> {
  const before = await getQuiz(db, id);
  await checkBook(db, input.bookId);
  await db.batch([
    db.update(quizzes).set({ bookId: input.bookId, title: input.title, image: input.image, timeSeconds: input.timeSeconds, updatedAt: new Date().toISOString() }).where(eq(quizzes.id, id)),
    db.delete(quizQuestions).where(eq(quizQuestions.quizId, id)),
    db.insert(quizQuestions).values(questionRows(id, input)),
  ]);
  // Muqova almashtirilsa yoki olib tashlansa, eski fayl diskdan o'chiriladi.
  if (before.image && before.image !== input.image) await removeQuizImage(before.image);
  return getQuiz(db, id);
}

/**
 * Ommaga ochish yoki yopish (faqat boshqaruvchi). Jamoaviy-birinchi viktorinani ochish uchun avval jamoaviy o'yin
 * tugagan bo'lishi kerak. Yopish har doim ruxsat etiladi.
 */
export async function setQuizPublic(db: Database, id: string, isPublic: boolean): Promise<Quiz> {
  const row = await db.query.quizzes.findFirst({ where: eq(quizzes.id, id) });
  if (!row) throw notFound("Viktorina topilmadi.");
  if (isPublic && row.teamRequired) {
    const [current] = await withQuestions(db, [row], INTERNAL_VIEWER);
    if (!current.teamDone) throw badRequest("Avval jamoaviy o'yin tugallanishi kerak.");
  }
  await db.update(quizzes).set({ isPublic, updatedAt: new Date().toISOString() }).where(eq(quizzes.id, id));
  return getQuiz(db, id);
}

export async function deleteQuiz(db: Database, id: string): Promise<void> {
  const before = await getQuiz(db, id);
  await db.delete(quizzes).where(eq(quizzes.id, id));
  if (before.image) await removeQuizImage(before.image);
}

// ── Jonli xonalar va kirish kodlari ────────────────────────────────

async function freshCode(db: Database): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 900_000;
    const code = String(100_000 + n);
    if (!(await db.query.quizSessions.findFirst({ where: eq(quizSessions.code, code), columns: { id: true } }))) return code;
  }
  throw new ApiException("internal_error", "Kod yaratib bo'lmadi. Qayta urining.", 500);
}

/**
 * Yangi jamoaviy xona ochadi (vaqtsiz). Bir viktorinada bir vaqtda faqat bitta ochiq (yopilmagan) xona bo'ladi:
 * oldingisini moderator yopgandan keyin yangisi ochiladi.
 */
export async function addQuizSession(db: Database, userId: string, quizId: string): Promise<Quiz> {
  await getQuiz(db, quizId);
  const open = await db.query.quizSessions.findFirst({
    where: and(eq(quizSessions.quizId, quizId), isNull(quizSessions.endedAt)),
    columns: { id: true },
  });
  if (open) throw badRequest("Avval joriy xonani yoping: bir vaqtda faqat bitta xona ochiq bo'ladi.");
  const code = await freshCode(db);
  await db.insert(quizSessions).values({ id: newId("qs"), quizId, startsAt: new Date().toISOString(), code, createdBy: userId });
  return getQuiz(db, quizId);
}

export async function removeQuizSession(db: Database, quizId: string, sessionId: string): Promise<Quiz> {
  const row = await db.query.quizSessions.findFirst({ where: and(eq(quizSessions.id, sessionId), eq(quizSessions.quizId, quizId)) });
  if (!row) throw notFound("Viktorina xonasi topilmadi.");
  // Natijasi bor xona o'chirilmaydi: aks holda jamoaviy natijalar sessiya_id'ni yo'qotib, yakka natijaga aylanardi.
  const [kept] = await db.select({ n: sql<number>`count(*)` }).from(quizResults).where(eq(quizResults.sessionId, sessionId));
  if ((kept?.n ?? 0) > 0) throw badRequest("Bu xonada natijalar bor, shuning uchun o'chirib bo'lmaydi.");
  await db.delete(quizSessions).where(eq(quizSessions.id, sessionId));
  return getQuiz(db, quizId);
}

/**
 * Xonani moderator yopadi: yangi kirish darhol yopiladi, o'yin tugagan bo'lsa natijalari saqlangan.
 * Allaqachon yopilgan xona o'zgarmaydi (idempotent). Ochiq xonada davom etayotgan o'yin (xotiradagi `quiz-game`)
 * bu chaqiruvga bog'liq emas: u o'z oqimida tugaydi, faqat yangi ulanishlar rad etiladi.
 */
export async function endQuizSession(db: Database, quizId: string, sessionId: string, now = Date.now()): Promise<Quiz> {
  const row = await db.query.quizSessions.findFirst({ where: and(eq(quizSessions.id, sessionId), eq(quizSessions.quizId, quizId)) });
  if (!row) throw notFound("Viktorina xonasi topilmadi.");
  if (!row.endedAt) {
    await db.update(quizSessions).set({ endedAt: new Date(now).toISOString() }).where(eq(quizSessions.id, sessionId));
  }
  return getQuiz(db, quizId);
}

/** Ball bo'yicha tartib (ko'p ball — yuqorida, teng ball — teng o'rin). `limit` faqat ko'rsatish uchun. */
function rankRows(entries: Omit<QuizRankRow, "rank">[], limit: number): QuizRankRow[] {
  const sorted = [...entries].sort((a, b) => b.score - a.score || b.correct - a.correct || a.name.localeCompare(b.name));
  const ranked: QuizRankRow[] = [];
  sorted.forEach((entry, i) => {
    const tied = i > 0 && sorted[i - 1].score === entry.score && sorted[i - 1].correct === entry.correct;
    ranked.push({ ...entry, rank: tied ? ranked[i - 1].rank : i + 1 });
  });
  return ranked.slice(0, limit);
}

/**
 * Viktorina bo'yicha natijalar tarixi: har bir jamoaviy o'tkazish (eng yangisi birinchi) va yakka natijalar
 * (har bir foydalanuvchining eng yaxshi balli). Ro'yxat har bir o'tkazish uchun `limit` tagacha ko'rsatiladi.
 */
export async function quizResultsHistory(db: Database, quizId: string, limit = 50): Promise<QuizResultsHistory> {
  const rows = await db
    .select({
      sessionId: quizResults.sessionId,
      startsAt: quizSessions.startsAt,
      userId: quizResults.userId,
      name: users.name,
      run: quizResults.run,
      score: quizResults.score,
      bonus: quizResults.bonus,
      correct: quizResults.correct,
      total: quizResults.total,
    })
    .from(quizResults)
    .leftJoin(users, eq(users.id, quizResults.userId))
    .leftJoin(quizSessions, eq(quizSessions.id, quizResults.sessionId))
    .where(eq(quizResults.quizId, quizId))
    .orderBy(asc(quizResults.createdAt), asc(sql`${quizResults}.rowid`));

  // Har bir o'tkazishda (sessiya + run) har bir foydalanuvchining natijasi bitta (bazada cheklangan).
  // Jamoaviy (sessiya) va yakka natijalar alohida; yakka natijada har bir viktorinada birinchisi hisoblanadi.
  type Entry = Omit<QuizRankRow, "rank">;
  const runs = new Map<string, { sessionId: string; run: number; startsAt: string; best: Map<string, Entry> }>();
  const soloBest = new Map<string, Entry>();
  for (const row of rows) {
    const entry: Entry = { userId: row.userId, name: row.name ?? "Kitobxon", score: row.score, bonus: row.bonus, correct: row.correct, total: row.total };
    if (!row.sessionId) {
      if (!soloBest.has(row.userId)) soloBest.set(row.userId, entry);
      continue;
    }
    const key = `${row.sessionId}\u0000${row.run}`;
    const bucket = runs.get(key) ?? { sessionId: row.sessionId, run: row.run, startsAt: row.startsAt ?? "", best: new Map<string, Entry>() };
    runs.set(key, bucket);
    if (!bucket.best.has(row.userId)) bucket.best.set(row.userId, entry);
  }

  const sessions = [...runs.values()]
    .map((bucket) => {
      const entries = [...bucket.best.values()];
      return { sessionId: bucket.sessionId, run: bucket.run, startsAt: bucket.startsAt, participants: entries.length, rows: rankRows(entries, limit) };
    })
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt) || b.run - a.run);
  return { sessions, solo: rankRows([...soloBest.values()], limit) };
}

/** Kod bo'yicha kirish. Yopilgan xonaga kirish rad etiladi; kutish va jonli holatlar ochiq. */
export async function joinByCode(db: Database, code: string): Promise<QuizJoin> {
  const row = await db.query.quizSessions.findFirst({ where: eq(quizSessions.code, code) });
  if (!row) throw notFound("Bunday xona topilmadi.");
  const status = quizSessionState(row);
  if (status === "ended") throw badRequest("Bu xona yopilgan.");
  return { quizId: row.quizId, sessionId: row.id, startsAt: row.startsAt, status };
}

/**
 * Yakka rejim natijasini saqlaydi (faqat kirgan foydalanuvchi). Viktorina ommaga ochiq va yakka yechish ochiq
 * bo'lishi shart. Bir foydalanuvchi bir necha marta yechsa, har biri alohida yoziladi. Javob tezligini server bilmaydi,
 * shuning uchun mijoz ballini «shuncha to'g'ri javob bilan olish mumkin bo'lgan oraliq»ga keltiradi;
 * ball yuborilmasa (eski ilova) eng kami yoziladi.
 */
export async function recordResult(db: Database, userId: string, input: QuizResultInput): Promise<{ score: number }> {
  // Jamoaviy natija faqat jonli xona oqimida (quiz-game) saqlanadi; HTTP orqali yuborilishi mumkin emas.
  if (input.sessionId) throw badRequest("Jamoaviy natija faqat jonli xonada saqlanadi.");
  const row = await db.query.quizzes.findFirst({ where: eq(quizzes.id, input.quizId) });
  if (!row) throw notFound("Viktorina topilmadi.");
  const [quiz] = await withQuestions(db, [row], INTERNAL_VIEWER);
  if (!quiz.isPublic || !quiz.soloOpen) throw forbidden("Yakka yechish hozir ochiq emas.");
  const bounds = quizScoreBounds(input.correct);
  const score = Math.min(bounds.max, Math.max(bounds.min, input.score ?? bounds.min));
  await db.insert(quizResults).values({ id: newId("qr"), quizId: input.quizId, sessionId: null, userId, correct: input.correct, total: input.total, score, bonus: 0 });
  // Yakka ball faollikka darhol qo'shiladi.
  await refreshUserActivity(db, userId);
  return { score };
}
