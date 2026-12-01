/** Viktorina reytingi: `?period=week|all` va `?mode=team|solo` (jamoaviy va yakka alohida). Hamma ko'radi. */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { quizLeaderboard } from "@/server/services/quiz-leaderboard";
import { QUIZ_LEADERBOARD_PERIODS, QUIZ_RESULT_MODES, type QuizLeaderboard } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({
  period: z.enum(QUIZ_LEADERBOARD_PERIODS).default("all"),
  /** team — jamoaviy (jonli), solo — yakka; aralashmaydi. */
  mode: z.enum(QUIZ_RESULT_MODES).default("team"),
});
type Query = z.infer<typeof querySchema>;

export const GET = defineRoute<Query, QuizLeaderboard>({
  schema: querySchema,
  source: "query",
  handler: ({ db, identity, input }) => quizLeaderboard(db, identity.userId, input.period, input.mode),
});

export const OPTIONS = GET;
