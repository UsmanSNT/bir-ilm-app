/** Viktorinalar: ro'yxat (hamma), yaratish/tahrirlash/o'chirish (admin va moderator). */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, badRequest, forbidden, notFound } from "@/server/http/errors";
import { QUIZ_WINDOW_RUN, placeBonus, quizMinutes, quizScoreBounds, quizSessionStatus, quizSoloOpen, type Quiz, type UserRole, type QuizInput, type QuizJoin, type QuizRankRow, type QuizResultInput, type QuizResultsHistory, type QuizSession } from "@/shared/contract";
import { refreshUserActivity } from "./library";
import { removeQuizImage } from "./quiz-media";
import { getUserRole } from "./roles";

const { quizzes, quizQuestions, quizSessions, quizResults, books, users } = schema;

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

async function sessionsFor(db: Database, quizIds: string[], staff: boolean): Promise<Map<string, QuizSession[]>> {
  const map = new Map<string, QuizSession[]>();
  if (!quizIds.length) return map;
  const rows = await db.select().from(quizSessions).where(inArray(quizSessions.quizId, quizIds)).orderBy(asc(quizSessions.startsAt));
  const counts = await db
    .select({ sessionId: quizResults.sessionId, n: sql<number>`count(distinct ${quizResults.userId})` })
    .from(quizResults)
    .where(inArray(quizResults.sessionId, rows.map((r) => r.id).length ? rows.map((r) => r.id) : [""]))
    .groupBy(quizResults.sessionId);
  const byId = new Map(counts.map((c) => [c.sessionId, Number(c.n)]));
  for (const r of rows) {
    const list = map.get(r.quizId) ?? [];
    // Kod faqat admin/moderatorga: oddiy foydalanuvchi uni ro'yxatdan ko'ra olmasin.
    list.push({
      id: r.id,
      quizId: r.quizId,
      startsAt: r.startsAt,
      endedAt: r.endedAt ?? null,
      startedAt: r.startedAt ?? null,
      finishedAt: r.finishedAt ?? null,
      code: staff ? r.code : null,
      participants: byId.get(r.id) ?? 0,
    });
    map.set(r.quizId, list);
  }
  return map;
}

async function withQuestions(db: Database, rows: Array<typeof quizzes.$inferSelect>, staff = false): Promise<Quiz[]> {
  if (!rows.length) return [];
  const sessions = await sessionsFor(db, rows.map((r) => r.id), staff);
  const questions = await db
    .select()
    .from(quizQuestions)
    .where(inArray(quizQuestions.quizId, rows.map((r) => r.id)))
    .orderBy(asc(quizQuestions.quizId), asc(quizQuestions.position));
  const now = Date.now();
  return rows.map((row) => {
    const own = questions
      .filter((q) => q.quizId === row.id)
      .map((q) => ({ prompt: q.prompt, choices: parseChoices(q.choices), answer: q.answer }));
    const quizSessionsOf = sessions.get(row.id) ?? [];
    const soloOpensAt = row.soloOpensAt ?? null;
    const soloOpen = quizSoloOpen({ playMode: row.playMode, soloOpensAt, sessions: quizSessionsOf }, now);
    return {
      id: row.id,
      title: row.title,
      bookId: row.bookId,
      image: row.image ?? null,
      timeSeconds: row.timeSeconds,
      playMode: row.playMode,
      minutes: quizMinutes(own.length),
      questionCount: own.length,
      // Shaffoflik: yakka yechish ochilmaguncha savollar (va javoblar) oddiy foydalanuvchiga yuborilmaydi.
      // Jonli o'yin savollarni serverda o'qiydi, shuning uchun bunga muhtoj emas.
      questions: staff || soloOpen ? own : [],
      soloOpensAt,
      soloOpen,
      sessions: quizSessionsOf,
      updatedAt: row.updatedAt,
    };
  });
}

/**
 * Viktorinani boshqarish huquqi: admin — hammasini; moderator — faqat o'zi yaratganini.
 * Ro'yxat, tahrirlash, sessiya qo'shish/o'chirish, boshlash/to'xtatish va jonli xona boshlovchisi shu qoidaga bo'ysunadi.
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

/** Ro'yxat: har bir viktorinaga viewer uchun `canManage` belgisi qo'yiladi. */
export async function listQuizzesFor(db: Database, userId: string): Promise<Quiz[]> {
  const role = await getUserRole(db, userId);
  const items = await listQuizzes(db, role === "admin" || role === "moderator");
  if (role === "admin") return items.map((q) => ({ ...q, canManage: true }));
  const own = await db.select({ id: quizzes.id }).from(quizzes).where(eq(quizzes.createdBy, userId));
  const ownIds = new Set(own.map((r) => r.id));
  return items.map((q) => ({ ...q, canManage: role === "moderator" && ownIds.has(q.id) }));
}

export async function listQuizzes(db: Database, staff = false): Promise<Quiz[]> {
  const rows = await db.select().from(quizzes).orderBy(asc(quizzes.createdAt));
  return withQuestions(db, rows, staff);
}

export async function getQuiz(db: Database, id: string, staff = true): Promise<Quiz> {
  const row = await db.query.quizzes.findFirst({ where: eq(quizzes.id, id) });
  if (!row) throw notFound("Viktorina topilmadi.");
  return (await withQuestions(db, [row], staff))[0];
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

/** Yakka vaqt faqat «Jamoaviy va yakka» uchun ma'noli; ISO ko'rinishda saqlanadi. */
function soloOpensOf(input: QuizInput): string | null {
  return input.playMode === "group_solo" && input.soloOpensAt ? new Date(input.soloOpensAt).toISOString() : null;
}

export async function createQuiz(db: Database, userId: string, input: QuizInput): Promise<Quiz> {
  await checkBook(db, input.bookId);
  const id = newId("qz");
  await db.batch([
    db.insert(quizzes).values({ id, bookId: input.bookId, title: input.title, image: input.image, timeSeconds: input.timeSeconds, playMode: input.playMode, soloOpensAt: soloOpensOf(input), createdBy: userId }),
    db.insert(quizQuestions).values(questionRows(id, input)),
  ]);
  return getQuiz(db, id);
}

/** Savollar to'liq almashtiriladi (yagona amal): tartib va to'g'ri javoblar har doim formadagidek bo'ladi. */
export async function updateQuiz(db: Database, id: string, input: QuizInput): Promise<Quiz> {
  const before = await getQuiz(db, id);
  await checkBook(db, input.bookId);
  await db.batch([
    db.update(quizzes).set({ bookId: input.bookId, title: input.title, image: input.image, timeSeconds: input.timeSeconds, playMode: input.playMode, soloOpensAt: soloOpensOf(input), updatedAt: new Date().toISOString() }).where(eq(quizzes.id, id)),
    db.delete(quizQuestions).where(eq(quizQuestions.quizId, id)),
    db.insert(quizQuestions).values(questionRows(id, input)),
  ]);
  // Muqova almashtirilsa yoki olib tashlansa, eski fayl diskdan o'chiriladi.
  if (before.image && before.image !== input.image) await removeQuizImage(before.image);
  return getQuiz(db, id);
}

export async function deleteQuiz(db: Database, id: string): Promise<void> {
  const before = await getQuiz(db, id);
  await db.delete(quizzes).where(eq(quizzes.id, id));
  if (before.image) await removeQuizImage(before.image);
}

// ── Jonli vaqtlar va kirish kodlari ────────────────────────────────

async function freshCode(db: Database): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 900_000;
    const code = String(100_000 + n);
    if (!(await db.query.quizSessions.findFirst({ where: eq(quizSessions.code, code), columns: { id: true } }))) return code;
  }
  throw new ApiException("internal_error", "Kod yaratib bo'lmadi. Qayta urining.", 500);
}

export async function addQuizSession(db: Database, userId: string, quizId: string, startsAt: string): Promise<Quiz> {
  await getQuiz(db, quizId);
  if (Date.parse(startsAt) < Date.now() - 60_000) throw badRequest("Boshlanish vaqti o'tib ketgan.");
  const code = await freshCode(db);
  await db.insert(quizSessions).values({ id: newId("qs"), quizId, startsAt: new Date(startsAt).toISOString(), code, createdBy: userId });
  return getQuiz(db, quizId);
}

export async function removeQuizSession(db: Database, quizId: string, sessionId: string): Promise<Quiz> {
  const row = await db.query.quizSessions.findFirst({ where: and(eq(quizSessions.id, sessionId), eq(quizSessions.quizId, quizId)) });
  if (!row) throw notFound("Viktorina vaqti topilmadi.");
  // Natijasi bor vaqt o'chirilmaydi: aks holda jamoaviy natijalar sessiya_id'ni yo'qotib, yakka natijaga aylanardi.
  const [kept] = await db.select({ n: sql<number>`count(*)` }).from(quizResults).where(eq(quizResults.sessionId, sessionId));
  if ((kept?.n ?? 0) > 0) throw badRequest("Bu vaqtda natijalar bor, shuning uchun o'chirib bo'lmaydi.");
  await db.delete(quizSessions).where(eq(quizSessions.id, sessionId));
  return getQuiz(db, quizId);
}

/**
 * Rejadagi vaqtni hozirga ko'chiradi: viktorina hamma uchun darhol ochiladi (admin/moderator «Hozir boshlash»).
 * Vaqti allaqachon kelgan sessiya o'zgarmaydi. Vaqt server soatidan olinadi.
 */
export async function startQuizSessionNow(db: Database, quizId: string, sessionId: string, now = Date.now()): Promise<Quiz> {
  const row = await db.query.quizSessions.findFirst({ where: and(eq(quizSessions.id, sessionId), eq(quizSessions.quizId, quizId)) });
  if (!row) throw notFound("Viktorina vaqti topilmadi.");
  // Qayta ochish: boshlanish vaqti hozirga o'tadi (kutilayotgan yoki tugagan xona ham qayta ochiladi).
  // Xona kutish holatida ochiladi: boshlovchi o'yinni boshlaguncha «jonli» emas.
  await db.update(quizSessions).set({ startsAt: new Date(now).toISOString(), endedAt: null, startedAt: null, finishedAt: null }).where(eq(quizSessions.id, sessionId));
  return getQuiz(db, quizId);
}

/**
 * Jonli sessiyani admin/moderator to'xtatadi: yangi kirish darhol yopiladi. Allaqachon to'xtatilgan sessiya
 * o'zgarmaydi (idempotent). Ochiq xonada davom etayotgan o'yin (xotiradagi `quiz-game`) bu chaqiruvga
 * bog'liq emas: u o'z oqimida tugaydi, faqat yangi ulanishlar rad etiladi.
 */
export async function endQuizSession(db: Database, quizId: string, sessionId: string, now = Date.now()): Promise<Quiz> {
  const row = await db.query.quizSessions.findFirst({ where: and(eq(quizSessions.id, sessionId), eq(quizSessions.quizId, quizId)) });
  if (!row) throw notFound("Viktorina vaqti topilmadi.");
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
 * Viktorina bo'yicha natijalar tarixi: har bir jonli sessiya (eng yangisi birinchi) va mustaqil natijalar
 * (har bir foydalanuvchining eng yaxshi balli). Ro'yxat har bir sessiya uchun `limit` tagacha ko'rsatiladi.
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

/** Kod bo'yicha kirish: qaysi viktorina va vaqt holati (hali ochilmagan / ochiq / tugagan). */
export async function joinByCode(db: Database, code: string): Promise<QuizJoin> {
  const row = await db.query.quizSessions.findFirst({ where: eq(quizSessions.code, code) });
  if (!row) throw notFound("Bunday xona topilmadi.");
  return { quizId: row.quizId, sessionId: row.id, startsAt: row.startsAt, status: quizSessionStatus(row.startsAt, Date.now(), row.endedAt) };
}

/**
 * Mustaqil rejim natijasini saqlaydi (faqat kirgan foydalanuvchi). Bir foydalanuvchi bir vaqtda bir necha marta
 * yechsa ham alohida yoziladi. Javob tezligini server bilmaydi, shuning uchun mijoz ballini «shuncha to'g'ri javob
 * bilan olish mumkin bo'lgan oraliq»ga keltiradi; ball yuborilmasa (eski ilova) eng kami yoziladi.
 */
export async function recordResult(db: Database, userId: string, input: QuizResultInput): Promise<{ score: number }> {
  const row = await db.query.quizzes.findFirst({ where: eq(quizzes.id, input.quizId) });
  if (!row) throw notFound("Viktorina topilmadi.");
  const quiz = (await withQuestions(db, [row], true))[0];
  const bounds = quizScoreBounds(input.correct);
  const score = Math.min(bounds.max, Math.max(bounds.min, input.score ?? bounds.min));
  // Vaqt oynasi ichida (sessionId bilan) yuborilgan natija — jamoaviy: hamma birga yechadi.
  if (input.sessionId) return recordWindowResult(db, userId, quiz.id, input, score);
  // Yakka yechish yopiq bo'lsa natija qabul qilinmaydi (jamoaviy bellashuvdan oldin javoblar tarqalmasin).
  if (!quiz.soloOpen) throw forbidden("Yakka yechish hali ochilmagan: jamoaviy viktorinadan keyin ochiladi.");
  await db.insert(quizResults).values({ id: newId("qr"), quizId: input.quizId, sessionId: null, userId, correct: input.correct, total: input.total, score, bonus: 0 });
  // Yakka ball faollikka darhol qo'shiladi.
  await refreshUserActivity(db, userId);
  return { score };
}

/**
 * Vaqt oynasi ichidagi jamoaviy natija: oyna ochiq bo'lishi kerak, bir foydalanuvchi uchun bir marta (birinchisi qoladi).
 * Top-3 bonusi har yuborilishdan keyin oyna bo'yicha qayta hisoblanadi — oyna yopilgach yuborilgan natija yakka bo'ladi.
 */
async function recordWindowResult(db: Database, userId: string, quizId: string, input: QuizResultInput, score: number): Promise<{ score: number }> {
  const session = await db.query.quizSessions.findFirst({ where: and(eq(quizSessions.id, input.sessionId!), eq(quizSessions.quizId, quizId)) });
  if (!session) throw badRequest("Bu vaqt shu viktorinaga tegishli emas.");
  if (quizSessionStatus(session.startsAt, Date.now(), session.endedAt) !== "open") {
    throw forbidden("Vaqt oynasi yopiq: natija qabul qilinmaydi. Endi yakka yechishingiz mumkin (ochiq bo'lsa).");
  }
  const sessionId = session.id;
  const existing = await db.query.quizResults.findFirst({
    where: and(eq(quizResults.sessionId, sessionId), eq(quizResults.run, QUIZ_WINDOW_RUN), eq(quizResults.userId, userId)),
    columns: { score: true },
  });
  if (existing) return { score: existing.score };

  await db
    .insert(quizResults)
    .values({ id: newId("qr"), quizId, sessionId, userId, correct: input.correct, total: input.total, score, bonus: 0, run: QUIZ_WINDOW_RUN })
    .onConflictDoNothing();
  await rankWindowBonuses(db, sessionId);
  return { score };
}

/** Oyna natijalarida 1–3-o'rin bonusini qayta hisoblaydi; o'zgargan foydalanuvchilarning faollik balli yangilanadi. */
async function rankWindowBonuses(db: Database, sessionId: string): Promise<void> {
  const rows = await db
    .select({ id: quizResults.id, userId: quizResults.userId, score: quizResults.score, bonus: quizResults.bonus })
    .from(quizResults)
    .where(and(eq(quizResults.sessionId, sessionId), eq(quizResults.run, QUIZ_WINDOW_RUN)));
  const ranked = rows.filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
  const rankOf = new Map<string, number>();
  let rank = 0;
  let prev: number | null = null;
  ranked.forEach((r, i) => {
    if (r.score !== prev) {
      rank = i + 1;
      prev = r.score;
    }
    rankOf.set(r.id, rank);
  });
  const changed = new Set<string>();
  for (const r of rows) {
    const next = rankOf.has(r.id) ? placeBonus(rankOf.get(r.id)!) : 0;
    if (next === r.bonus) continue;
    await db.update(quizResults).set({ bonus: next }).where(eq(quizResults.id, r.id));
    changed.add(r.userId);
  }
  for (const userId of changed) {
    try {
      await refreshUserActivity(db, userId);
    } catch (error) {
      console.error("[quizzes] faollik ballini yangilab bo'lmadi", userId, error);
    }
  }
}
