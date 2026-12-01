/** Viktorina umumiy reytingi: `?period=week` (so'nggi 7 kun) yoki `all` (umumiy). Hamma ko'radi. */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { quizLeaderboard } from "@/server/services/quiz-leaderboard";
import { QUIZ_LEADERBOARD_PERIODS, type QuizLeaderboard } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({ period: z.enum(QUIZ_LEADERBOARD_PERIODS).default("all") });
type Query = z.infer<typeof querySchema>;

export const GET = defineRoute<Query, QuizLeaderboard>({
  schema: querySchema,
  source: "query",
  handler: ({ db, identity, input }) => quizLeaderboard(db, identity.userId, input.period),
});

export const OPTIONS = GET;
