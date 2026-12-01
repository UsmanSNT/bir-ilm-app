/**
 * Viktorina umumiy reytingi (Kahoot kabi): har bir foydalanuvchi uchun har bir viktorinadagi
 * ENG YAXSHI ball olinadi va qo'shiladi. Shu sababli bitta viktorinani qayta-qayta o'ynab ball yig'ib bo'lmaydi.
 */
import { and, gte, inArray, max, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import type { QuizLeaderboard, QuizLeaderboardPeriod, QuizLeaderboardRow } from "@/shared/contract";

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

export async function quizLeaderboard(db: Database, viewerId: string, period: QuizLeaderboardPeriod, now = Date.now()): Promise<QuizLeaderboard> {
  const since = period === "week" ? gte(quizResults.createdAt, sqliteStamp(now - WEEK_MS)) : undefined;
  const best = await db
    .select({
      userId: quizResults.userId,
      quizId: quizResults.quizId,
      score: sql<number>`${max(quizResults.score)}`,
      correct: sql<number>`${max(quizResults.correct)}`,
    })
    .from(quizResults)
    .where(since ? and(since) : undefined)
    .groupBy(quizResults.userId, quizResults.quizId);

  const ranked = rankTotals(best.map((b) => ({ ...b, score: Number(b.score), correct: Number(b.correct) })));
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
  return { period, rows: top.map(decorate), me: mine ? decorate(mine) : null };
}
