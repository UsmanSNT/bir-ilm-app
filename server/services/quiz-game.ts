/**
 * Jonli viktorina xonalari: ochiq o'yinlar ro'yxati va natijalarni bazaga yozish.
 *
 * Xona viktorina VAQTI (quiz_sessions) bilan bir xil: xona kodi — o'yin PIN'i. O'yin holati serverning
 * xotirasida turadi (server qayta ishga tushsa, boshlanmagan o'yin yo'qoladi); yakuniy natijalar esa
 * `quiz_results` ga yoziladi, shuning uchun «ishtirokchilar soni» o'yindan keyin ham to'g'ri qoladi.
 */
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { badRequest, notFound } from "@/server/http/errors";
import { QUIZ_SESSION_OPENS_BEFORE_MIN, placeBonus, quizSessionStatus } from "@/shared/contract";
import { QuizGame, type Clock, type GameHooks, type GameQuestion, type GameResult } from "./quiz-game-engine";
import { refreshUserActivity } from "./library";
import { getQuiz } from "./quizzes";

const { quizSessions, quizResults } = schema;

/** Harakatsiz turgan xona shu muddatdan keyin xotiradan olib tashlanadi. */
const IDLE_MS = 3 * 60 * 60_000;

const games = new Map<string, QuizGame>();
const opening = new Map<string, Promise<QuizGame>>();
/** Har bir xona uchun: admin sessiyani to'xtatganini kuzatuvchi taymer. */
const watchers = new Map<string, ReturnType<typeof setInterval>>();
/** Sessiya to'xtatilganini bazadan tekshirish oralig'i. */
const WATCH_MS = 3_000;

function stopWatcher(sessionId: string) {
  const timer = watchers.get(sessionId);
  if (timer) clearInterval(timer);
  watchers.delete(sessionId);
}

/**
 * `ended_at` paydo bo'lsa (admin «Jonlini to'xtatish») o'yinni tugatadi. Viktorina API jarayonida, o'yin esa
 * shu WebSocket jarayonida turgani uchun holat bazadan o'qiladi.
 */
function watchSessionEnd(db: Database, sessionId: string, game: QuizGame) {
  const timer = setInterval(() => {
    void (async () => {
      const row = await db.query.quizSessions.findFirst({ where: eq(quizSessions.id, sessionId), columns: { endedAt: true } });
      if (!row?.endedAt) return;
      stopWatcher(sessionId);
      game.finishNow(true);
    })().catch((error) => console.error("[quiz-game] to'xtatishni tekshirib bo'lmadi", error));
  }, WATCH_MS);
  watchers.set(sessionId, timer);
}

const newId = (prefix: string) =>
  `${prefix}_${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("")}`;

/** Server tomonida savol va to'g'ri javoblar (mijozga yuborilmaydi). */
export async function loadQuestions(db: Database, quizId: string): Promise<{ title: string; timeSeconds: number; questions: GameQuestion[] }> {
  // Savollar serverning o'zida ishlatiladi: har doim to'liq ro'yxat (foydalanuvchiga yopiqligidan qat'i nazar).
  const quiz = await getQuiz(db, quizId, true);
  return { title: quiz.title, timeSeconds: quiz.timeSeconds, questions: quiz.questions.map((q) => ({ prompt: q.prompt, choices: q.choices, answer: q.answer })) };
}

/** Yozilishi kutilayotgan natijalar (yakunlash va bazaga yozish): server to'xtaganda shularni kutamiz. */
const pendingSaves = new Set<Promise<unknown>>();

function track(work: Promise<unknown>): Promise<unknown> {
  pendingSaves.add(work);
  void work.finally(() => pendingSaves.delete(work));
  return work;
}

/**
 * Boshlangan, lekin uzoq vaqt harakatsiz o'yin natijasiz o'chirilmaydi: avval yakunlanadi (natijalar saqlanadi).
 * Boshlanmagan xona shunchaki yopiladi.
 */
function sweep(now = Date.now()) {
  for (const [id, game] of games) {
    if (now - game.lastActivity < IDLE_MS) continue;
    if (game.phase === "question" || game.phase === "reveal") game.finishNow(true);
    game.dispose();
    games.delete(id);
    stopWatcher(id);
  }
}

/**
 * Server to'xtayotganda (deploy, restart): boshlangan o'yinlar yakunlanadi va natijalari bazaga yoziladi,
 * yozilishi tugaguncha kutiladi. Boshlanmagan xonalar e'tiborsiz qoldiriladi.
 */
export async function flushActiveGames(): Promise<void> {
  for (const [id, game] of games) {
    if (game.phase === "question" || game.phase === "reveal") game.finishNow(true);
    stopWatcher(id);
  }
  await Promise.allSettled([...pendingSaves]);
}

/**
 * Viktorina vaqti uchun xonani qaytaradi (yo'q bo'lsa ochadi). Kirish ochilmagan yoki yopilgan vaqtga
 * yangi xona ochilmaydi; allaqachon boshlangan o'yinga esa vaqt oynasi yopilgandan keyin ham kirish mumkin.
 * `hooks` faqat xona yangi ochilganda ishlatiladi.
 */
export async function openGame(db: Database, sessionId: string, hooks: Omit<GameHooks, "onResults">, clock?: Clock): Promise<QuizGame> {
  sweep();
  const existing = games.get(sessionId);
  if (existing) return existing;
  const pending = opening.get(sessionId);
  if (pending) return pending;

  const promise = (async () => {
    const session = await db.query.quizSessions.findFirst({ where: eq(quizSessions.id, sessionId) });
    if (!session) throw notFound("Viktorina vaqti topilmadi.");
    const status = quizSessionStatus(session.startsAt, Date.now(), session.endedAt);
    if (status === "upcoming") throw badRequest(`Hali boshlanmadi. Kirish ${QUIZ_SESSION_OPENS_BEFORE_MIN} daqiqa oldin ochiladi.`);
    if (status === "closed") throw badRequest("Bu viktorinaning vaqti o'tib ketgan.");
    const quiz = await loadQuestions(db, session.quizId);
    const game = new QuizGame(
      { sessionId, quizId: session.quizId, title: quiz.title, code: session.code, total: quiz.questions.length },
      {
        ...hooks,
        onResults: (results, total) => {
          track(
            saveResults(db, session.quizId, sessionId, results, total)
              .catch((error) => console.error("[quiz-game] natijani saqlab bo'lmadi", error))
              .finally(() => markSessionFinished(db, sessionId).catch((error) => console.error("[quiz-game] tugash vaqtini yozib bo'lmadi", error))),
          );
        },
      },
      clock,
    );
    games.set(sessionId, game);
    watchSessionEnd(db, sessionId, game);
    return game;
  })();
  opening.set(sessionId, promise);
  try {
    return await promise;
  } finally {
    opening.delete(sessionId);
  }
}

export function findGame(sessionId: string): QuizGame | undefined {
  return games.get(sessionId);
}

/** Boshlovchi o'yinni boshladi: sessiya «jonli» hisoblanadi (oldingi tugash belgisi tozalanadi). */
export async function markSessionStarted(db: Database, sessionId: string): Promise<void> {
  await db
    .update(quizSessions)
    .set({ startedAt: new Date().toISOString(), finishedAt: null, runCount: sql`${quizSessions.runCount} + 1` })
    .where(eq(quizSessions.id, sessionId));
}

/** O'yin yakuniga yetdi (natijalar saqlandi): endi jonli emas. */
export async function markSessionFinished(db: Database, sessionId: string): Promise<void> {
  await db.update(quizSessions).set({ finishedAt: new Date().toISOString() }).where(eq(quizSessions.id, sessionId));
}

/** «Yangi o'yin»: xona yana kutish holatiga qaytadi — boshlovchi qayta boshlaguncha jonli emas. */
export async function markSessionReset(db: Database, sessionId: string): Promise<void> {
  await db.update(quizSessions).set({ startedAt: null, finishedAt: null }).where(eq(quizSessions.id, sessionId));
}

/**
 * Jamoaviy o'yin natijalarini saqlaydi: har bir o'yinchiga bitta qator, 1–3-o'rin bonusi bilan.
 *
 * - Bir sessiyadan natija to'plami faqat bir marta yoziladi: qayta boshlangan o'yin qo'shilmaydi.
 * - Bonus faqat balli (score > 0) o'yinchilarga beriladi: hech kim javob bermasa, hammasi «1-o'rin» bo'lib qolmasin.
 * - Yozish muvaffaqiyatsiz bo'lsa qayta urinadi (batch atomik: qisman yozilmaydi).
 * - Yozilgandan keyin har bir ishtirokchining faollar balli qayta hisoblanadi (xato natijani yozishni bekor qilmaydi).
 */
export async function saveResults(
  db: Database,
  quizId: string,
  sessionId: string,
  results: GameResult[],
  total: number,
  retryDelaysMs: number[] = [500, 1500],
): Promise<void> {
  if (!results.length) return;
  const session = await db.query.quizSessions.findFirst({ where: eq(quizSessions.id, sessionId), columns: { runCount: true } });
  // Joriy o'tkazish (boshlanmagan bo'lsa — 1-o'tkazish deb olinadi).
  const run = Math.max(1, session?.runCount ?? 1);
  const [existing] = await db
    .select({ n: sql<number>`count(*)` })
    .from(quizResults)
    .where(and(eq(quizResults.sessionId, sessionId), eq(quizResults.run, run)));
  if ((existing?.n ?? 0) > 0) return;

  const rows = results.map((r) => ({
    id: newId("qr"),
    quizId,
    sessionId,
    userId: r.userId,
    correct: Math.min(r.correct, total),
    total,
    score: r.score,
    bonus: r.score > 0 ? placeBonus(r.rank) : 0,
    run,
  }));
  // D1 bitta so'rovda 100 tagacha parametr qabul qiladi: qatorlar bo'laklab yoziladi.
  const CHUNK = 10;
  for (let attempt = 0; ; attempt++) {
    const statements = [];
    for (let i = 0; i < rows.length; i += CHUNK) {
      statements.push(db.insert(quizResults).values(rows.slice(i, i + CHUNK)).onConflictDoNothing());
    }
    try {
      await db.batch(statements as [(typeof statements)[number], ...(typeof statements)[number][]]);
      break;
    } catch (error) {
      if (attempt >= retryDelaysMs.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
    }
  }

  for (const r of results) {
    try {
      await refreshUserActivity(db, r.userId);
    } catch (error) {
      console.error("[quiz-game] faollik ballini yangilab bo'lmadi", r.userId, error);
    }
  }
}

/** Sinov uchun: xonalarni tozalaydi. */
export function resetGames(): void {
  for (const game of games.values()) game.dispose();
  games.clear();
  for (const id of [...watchers.keys()]) stopWatcher(id);
  opening.clear();
}
