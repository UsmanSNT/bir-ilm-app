/**
 * Viktorina umumiy reytingi (Kahoot kabi): har bir foydalanuvchi uchun har bir viktorinadagi
 * BIRINCHI natija olinadi va qo'shiladi. Qayta yechish natijani o'zgartirmaydi.
 */
import { asc, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import type { QuizLeaderboard, QuizLeaderboardPeriod, QuizLeaderboardRow, QuizResultMode } from "@/shared/contract";

const { quizResults, users } = schema;
const WEEK_MS = 7 * 86_400_000;
export const LEADERBOARD_LIMIT = 50;

type Best = { userId: string; quizId: string; score: number; correct: number };
type Total = Omit<QuizLeaderboardRow, "rank" | "name" | "avatarUrl">;

/** SQLite CURRENT_TIMESTAMP bilan bir xil ko'rinish ("YYYY-MM-DD HH:MM:SS", UTC) — satr sifatida solishtiriladi. */
export function sqliteStamp(ms: number): string {
  return new Date(ms).toISOString().replace("T", " ").slice(0, 19);
}

/** Har (foydalanuvchi, viktorina) juftligining eng yaxshisidan foydalanuvchi jami; tartiblangan, teng ball — bir xil o'rin. */
export function rankTotals(best: Best[]): Array<Total & { rank: number }> {
  const totals = new Map<string, Total>();
  for (const row of best) {
    const t = totals.get(row.userId) ?? { userId: row.userId, score: 0, quizzes: 0, correct: 0 };
    t.score += row.score;
    t.quizzes += 1;
    t.correct += row.correct;
    totals.set(row.userId, t);
  }
  const sorted = [...totals.values()].sort((a, b) => b.score - a.score || b.correct - a.correct || a.userId.localeCompare(b.userId));
  let rank = 0;
  return sorted.map((t, i) => {
    if (i === 0 || t.score !== sorted[i - 1].score) rank = i + 1;
    return { ...t, rank };
  });
}

/**
 * `mode` — jamoaviy (jonli o'yin, session_id bor) yoki yakka (session_id yo'q); ular aralashmaydi.
 * Har (foydalanuvchi, viktorina) uchun BIRINCHI natija olinadi; davr filtri shu birinchi natija vaqtiga qo'llanadi.
 */
export async function quizLeaderboard(
  db: Database,
  viewerId: string,
  period: QuizLeaderboardPeriod,
  mode: QuizResultMode,
  now = Date.now(),
): Promise<QuizLeaderboard> {
  const rows = await db
    .select({
      userId: quizResults.userId,
      quizId: quizResults.quizId,
      // Reyting bali: o'yin bali + jamoaviy o'rin bonusi.
      score: sql<number>`${quizResults.score} + ${quizResults.bonus}`,
      correct: quizResults.correct,
      createdAt: quizResults.createdAt,
    })
    .from(quizResults)
    .where(mode === "team" ? isNotNull(quizResults.sessionId) : isNull(quizResults.sessionId))
    .orderBy(asc(quizResults.createdAt), asc(sql`${quizResults}.rowid`));

  const cutoff = period === "week" ? sqliteStamp(now - WEEK_MS) : null;
  const first = new Map<string, Best & { createdAt: string }>();
  for (const row of rows) {
    const key = `${row.userId}\u0000${row.quizId}`;
    if (!first.has(key)) first.set(key, { userId: row.userId, quizId: row.quizId, score: row.score, correct: row.correct, createdAt: row.createdAt });
  }
  const counted = [...first.values()].filter((r) => !cutoff || r.createdAt >= cutoff);

  const ranked = rankTotals(counted);
  const top = ranked.slice(0, LEADERBOARD_LIMIT);
  const mine = ranked.find((r) => r.userId === viewerId) ?? null;
  const ids = [...new Set([...top.map((r) => r.userId), ...(mine ? [mine.userId] : [])])];
  const people = ids.length
    ? await db.select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl }).from(users).where(inArray(users.id, ids))
    : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  const decorate = (r: Total & { rank: number }): QuizLeaderboardRow => ({
    ...r,
    name: byId.get(r.userId)?.name ?? "Kitobxon",
    avatarUrl: byId.get(r.userId)?.avatarUrl ?? null,
  });
  return { period, mode, rows: top.map(decorate), me: mine ? decorate(mine) : null };
}
