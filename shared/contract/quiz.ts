/** Viktorinalar: kitob bo'yicha savollar. Admin/moderator boshqaradi, hamma yechadi. */
import { z } from "zod";

export const QUIZ_LIMITS = {
  title: 120,
  prompt: 300,
  choice: 150,
  minChoices: 2,
  maxChoices: 6,
  maxQuestions: 50,
} as const;

/**
 * Ball tizimi — mustaqil va jonli rejimda bir xil:
 *  - noto'g'ri yoki javobsiz savol — 0 ball;
 *  - to'g'ri javob — 500…1000 ball: savol ochilgan zahoti javob bersangiz 1000, vaqt tugashiga yaqin 500;
 *  - ketma-ket to'g'ri javoblar bonusi: ikkinchisidan boshlab har biriga +50, eng ko'pi +250.
 * Umumiy ball — savollar ballarining yig'indisi.
 */
export const QUIZ_POINTS = {
  /** Bitta savolga javob berish vaqti (millisekund). */
  limitMs: 20_000,
  min: 500,
  max: 1000,
  streakStep: 50,
  streakMax: 5,
} as const;

export type QuestionPoints = { base: number; bonus: number; total: number };

/** `streak` — shu javobni qo'shib hisoblaganda ketma-ket to'g'ri javoblar soni (birinchisi uchun 1). */
export function questionPoints(correct: boolean, elapsedMs: number, streak: number, limitMs: number = QUIZ_POINTS.limitMs): QuestionPoints {
  if (!correct) return { base: 0, bonus: 0, total: 0 };
  const ratio = Number.isFinite(elapsedMs) ? Math.min(1, Math.max(0, elapsedMs / limitMs)) : 1;
  const base = Math.round(QUIZ_POINTS.max - (QUIZ_POINTS.max - QUIZ_POINTS.min) * ratio);
  const bonus = Math.min(Math.max(streak - 1, 0), QUIZ_POINTS.streakMax) * QUIZ_POINTS.streakStep;
  return { base, bonus, total: base + bonus };
}

/** `correct` ta to'g'ri javob bilan olish mumkin bo'lgan eng kam va eng ko'p ball. */
export function quizScoreBounds(correct: number): { min: number; max: number } {
  let max = 0;
  for (let k = 1; k <= correct; k++) max += QUIZ_POINTS.max + Math.min(k - 1, QUIZ_POINTS.streakMax) * QUIZ_POINTS.streakStep;
  return { min: correct * QUIZ_POINTS.min, max };
}

const choiceText = z.string().trim().min(1, "Variant matnini yozing.").max(QUIZ_LIMITS.choice, `Variant ${QUIZ_LIMITS.choice} belgidan oshmasin.`);

export const quizQuestionSchema = z
  .object({
    prompt: z.string().trim().min(1, "Savol matnini yozing.").max(QUIZ_LIMITS.prompt, `Savol ${QUIZ_LIMITS.prompt} belgidan oshmasin.`),
    choices: z.array(choiceText).min(QUIZ_LIMITS.minChoices, `Kamida ${QUIZ_LIMITS.minChoices} ta variant kerak.`).max(QUIZ_LIMITS.maxChoices, `${QUIZ_LIMITS.maxChoices} tadan ko'p variant bo'lmasin.`),
    /** To'g'ri variantning tartib raqami (0 dan). */
    answer: z.number().int().min(0),
  })
  .refine((q) => q.answer < q.choices.length, { message: "To'g'ri javobni belgilang.", path: ["answer"] })
  .refine((q) => new Set(q.choices.map((c) => c.toLowerCase())).size === q.choices.length, { message: "Variantlar bir xil bo'lmasin.", path: ["choices"] });

/** Muqova rasmi hajmi (bayt) — server va brauzer bir xil chegarani qo'llaydi. */
export const QUIZ_IMAGE_MAX_BYTES = 6 * 1024 * 1024;
/** Viktorina muqovasi: quiz-media endpoint qaytargan yo'l. */
export const QUIZ_IMAGE_PATTERN = /^\/media\/quiz\/[a-z0-9]{16,32}\.(jpg|png|webp)$/;

/** Javob vaqti tanlovi (soniya). */
export const QUIZ_TIME_OPTIONS = [5, 10, 20, 30, 40, 50, 60] as const;
export const QUIZ_PLAY_MODES = ["group", "group_solo"] as const;
export type QuizPlayMode = (typeof QUIZ_PLAY_MODES)[number];

export const quizInputSchema = z.object({
  title: z.string().trim().min(1, "Viktorina nomini yozing.").max(QUIZ_LIMITS.title),
  /** Bog'langan kitob (ixtiyoriy). */
  bookId: z.string().trim().min(1).max(96).nullable().default(null),
  /** Muqova rasmi (ixtiyoriy). */
  image: z.string().regex(QUIZ_IMAGE_PATTERN, "Rasm noto‘g‘ri.").nullable().default(null),
  /** Har bir savolga javob vaqti (soniya): 5…60, faqat shu qiymatlardan biri. */
  timeSeconds: z.number().int().refine((v) => (QUIZ_TIME_OPTIONS as readonly number[]).includes(v), "Vaqtni ro‘yxatdan tanlang.").default(20),
  /** Kim o'ynaydi: faqat jamoaviy, yoki jamoaviy va yakka. */
  playMode: z.enum(QUIZ_PLAY_MODES).default("group"),
  /**
   * Yakka yechish ochiladigan vaqt (ixtiyoriy, faqat «Jamoaviy va yakka»). Bo'sh bo'lsa — jamoaviy o'yin
   * o'tgach ochiladi. Shaffoflik uchun: jamoaviy bellashuvdan oldin javoblar tarqalmasin.
   */
  soloOpensAt: z.string().datetime({ message: "Sana va vaqtni tanlang." }).nullable().default(null),
  questions: z.array(quizQuestionSchema).min(1, "Kamida bitta savol kerak.").max(QUIZ_LIMITS.maxQuestions, `${QUIZ_LIMITS.maxQuestions} tadan ko'p savol bo'lmasin.`),
});
export type QuizInput = z.infer<typeof quizInputSchema>;
export type QuizQuestionInput = z.infer<typeof quizQuestionSchema>;

/** Jonli viktorina: kirish boshlanishidan necha daqiqa oldin ochiladi va qancha vaqt ochiq qoladi. */
export const QUIZ_SESSION_OPENS_BEFORE_MIN = 10;
export const QUIZ_SESSION_OPEN_FOR_MIN = 180;

export const quizSessionInputSchema = z.object({ startsAt: z.string().datetime({ message: "Sana va vaqtni tanlang." }) });
export type QuizSessionInput = z.infer<typeof quizSessionInputSchema>;

export const joinQuizSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Xona kodi 6 ta raqamdan iborat.") });
export type JoinQuizInput = z.infer<typeof joinQuizSchema>;

export const quizResultSchema = z.object({
  quizId: z.string().min(1).max(40),
  sessionId: z.string().min(1).max(40).nullable().default(null),
  correct: z.number().int().min(0).max(QUIZ_LIMITS.maxQuestions),
  total: z.number().int().min(1).max(QUIZ_LIMITS.maxQuestions),
  /** Mustaqil rejimda mijoz hisoblagan ball (server uni imkoniyat oralig'iga keltiradi). Eski ilovalar yubormaydi. */
  score: z.number().int().min(0).max(QUIZ_LIMITS.maxQuestions * (QUIZ_POINTS.max + QUIZ_POINTS.streakStep * QUIZ_POINTS.streakMax)).optional(),
}).refine((r) => r.correct <= r.total, { message: "Natija noto'g'ri.", path: ["correct"] });
export type QuizResultInput = z.infer<typeof quizResultSchema>;

/** Jonli viktorinaning bitta vaqti. `code` faqat admin/moderatorga beriladi. */
export type QuizSession = {
  id: string;
  quizId: string;
  startsAt: string;
  /** Admin to'xtatgan vaqt; bo'lmasa `null`. */
  endedAt: string | null;
  /** Boshlovchi o'yinni boshlagan vaqt; boshlanmagan bo'lsa `null`. */
  startedAt: string | null;
  /** O'yin yakunlangan (natijalar saqlangan) vaqt; bo'lmasa `null`. */
  finishedAt: string | null;
  code: string | null;
  participants: number;
};

/**
 * «Jonli» — faqat boshlovchi o'yinni boshlagan va u hali tugamagan payt.
 * Vaqti kelgan, lekin boshlanmagan sessiya jonli emas (kirish ochiq — kutish xonasi).
 * Kirish oynasi yopilgan bo'lsa (masalan, server o'yin o'rtasida qayta ishga tushgan) ham jonli emas.
 */
export function isQuizSessionLive(
  session: { startsAt: string; endedAt?: string | null; startedAt?: string | null; finishedAt?: string | null },
  now = Date.now(),
): boolean {
  if (!session.startedAt || session.finishedAt) return false;
  return quizSessionStatus(session.startsAt, now, session.endedAt ?? null) === "open";
}

/** Umumiy reyting: har bir foydalanuvchining har bir viktorinadagi BIRINCHI natijasi yig'indisi (jamoaviy va yakka alohida). */
export const QUIZ_LEADERBOARD_PERIODS = ["week", "all"] as const;
export type QuizLeaderboardPeriod = (typeof QUIZ_LEADERBOARD_PERIODS)[number];
export type QuizLeaderboardRow = {
  rank: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** Har viktorinadagi birinchi natija ballari yig'indisi. */
  score: number;
  /** Nechta viktorinada qatnashgan. */
  quizzes: number;
  /** Jami to'g'ri javoblar (birinchi urinishlar bo'yicha). */
  correct: number;
};
export type QuizLeaderboard = { period: QuizLeaderboardPeriod; mode: "team" | "solo"; rows: QuizLeaderboardRow[]; me: QuizLeaderboardRow | null };

/** `score` — o'yin balli; `bonus` — jamoaviy 1–3-o'rin bonusi (yakkada 0). */
export type QuizRankRow = { rank: number; userId: string; name: string; score: number; bonus: number; correct: number; total: number };
/** Bitta o'tkazish (sessiyaning `run`-chi o'tkazishi) natijalari. Har bir o'tkazish alohida; eskisi saqlanadi. */
export type QuizSessionResults = { sessionId: string; run: number; startsAt: string; participants: number; rows: QuizRankRow[] };
export type QuizResultsHistory = { sessions: QuizSessionResults[]; solo: QuizRankRow[] };

export type QuizJoin = { quizId: string; sessionId: string; startsAt: string; status: "upcoming" | "open" | "closed" };

/**
 * Holat: kirish ochilishidan oldin / ochiq / tugagan. Admin to'xtatgan (`endedAt`) sessiya darhol yopiq;
 * to'xtatilgandan keyin vaqt oynasi qayta ochilmaydi (qayta boshlash `endedAt` ni tozalaydi).
 */
export function quizSessionStatus(startsAt: string, now = Date.now(), endedAt: string | null = null): QuizJoin["status"] {
  if (endedAt && now >= Date.parse(endedAt)) return "closed";
  const start = Date.parse(startsAt);
  if (now < start - QUIZ_SESSION_OPENS_BEFORE_MIN * 60_000) return "upcoming";
  if (now > start + QUIZ_SESSION_OPEN_FOR_MIN * 60_000) return "closed";
  return "open";
}

export type Quiz = {
  id: string;
  title: string;
  bookId: string | null;
  image: string | null;
  /** Har bir savolga javob vaqti (soniya). */
  timeSeconds: number;
  /** Kim o'ynaydi. */
  playMode: QuizPlayMode;
  /** Taxminiy vaqt (daqiqa): savol soniga qarab. */
  minutes: number;
  /** Savollar soni (savollar yopiq bo'lsa ham ma'lum). */
  questionCount: number;
  /**
   * Savollar va javoblar. Yakka yechish ochilmaguncha oddiy foydalanuvchiga BO'SH keladi
   * (jonli o'yin savollarni serverdan oladi); admin/moderatorga har doim to'liq.
   */
  questions: QuizQuestionInput[];
  /** Admin belgilagan yakka yechish vaqti; `null` — jamoaviy o'yindan keyin. */
  soloOpensAt: string | null;
  /** Hozir yakka (mustaqil) yechish mumkinmi. */
  soloOpen: boolean;
  /** Jonli o'tkazish vaqtlari (boshlanish bo'yicha tartiblangan). */
  sessions: QuizSession[];
  /** Joriy foydalanuvchi shu viktorinani boshqara oladimi (admin — hammasi; moderator — o'zinikini). Ro'yxatda qo'yiladi. */
  canManage?: boolean;
  updatedAt: string;
};

export const quizMinutes = (questionCount: number) => Math.max(1, Math.round(questionCount / 2));


/**
 * Yakka yechish ochiqmi. Faqat «Jamoaviy va yakka» viktorinada; ochiladi, agar:
 *  - jamoaviy o'yin bo'lib o'tgan bo'lsa (tugagan, to'xtatilgan yoki kirish oynasi yopilgan), yoki
 *  - admin belgilagan vaqt kelgan bo'lsa, yoki
 *  - jonli vaqt ham, sana ham belgilanmagan bo'lsa (sof yakka viktorina).
 */
export function quizSoloOpen(
  quiz: { playMode: QuizPlayMode; soloOpensAt: string | null; sessions: Array<{ startsAt: string; endedAt?: string | null; finishedAt?: string | null }> },
  now = Date.now(),
): boolean {
  if (quiz.playMode !== "group_solo") return false;
  const teamDone = quiz.sessions.some((s) => Boolean(s.finishedAt) || quizSessionStatus(s.startsAt, now, s.endedAt ?? null) === "closed");
  if (teamDone) return true;
  if (quiz.soloOpensAt) return now >= Date.parse(quiz.soloOpensAt);
  return quiz.sessions.length === 0;
}

/**
 * Jamoaviy o'yin g'oliblari uchun qo'shimcha ball (o'yin ballidan tashqari): 1-, 2- va 3-o'rin.
 * Teng ball bo'lsa, bir xil o'rin egalari bir xil bonusni oladi. Qiymatlar — loyiha sozlamasi.
 */
export const QUIZ_PLACE_BONUS = { 1: 1000, 2: 600, 3: 300 } as const;

/** Vaqt oynasida (boshlovchisiz) yuborilgan jamoaviy natijalarning o'tkazish raqami. Jonli xona o'tkazishlari 1 dan boshlanadi. */
export const QUIZ_WINDOW_RUN = 0;

/** `rank` — jamoaviy o'yindagi o'rin (1 dan boshlab). 1–3 dan tashqarisi — bonus yo'q. */
export function placeBonus(rank: number): number {
  return rank >= 1 && rank <= 3 ? QUIZ_PLACE_BONUS[rank as 1 | 2 | 3] : 0;
}

/** Viktorina ballarining faollar (user_activity) ballidagi ulushi: 10 viktorina balli = 1 faollik balli. */
export const QUIZ_ACTIVITY_DIVISOR = 10;

export function quizActivityPoints(points: number): number {
  return Math.max(0, Math.floor(points / QUIZ_ACTIVITY_DIVISOR));
}

/** Natija turi: jamoaviy (jonli o'yin) va yakka alohida hisoblanadi. */
export const QUIZ_RESULT_MODES = ["team", "solo"] as const;
export type QuizResultMode = (typeof QUIZ_RESULT_MODES)[number];
