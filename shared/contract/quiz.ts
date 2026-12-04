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

export const quizInputSchema = z.object({
  title: z.string().trim().min(1, "Viktorina nomini yozing.").max(QUIZ_LIMITS.title),
  /** Bog'langan kitob (ixtiyoriy). */
  bookId: z.string().trim().min(1).max(96).nullable().default(null),
  /** Muqova rasmi (ixtiyoriy). */
  image: z.string().regex(QUIZ_IMAGE_PATTERN, "Rasm noto‘g‘ri.").nullable().default(null),
  /** Har bir savolga javob vaqti (soniya): 5…60, faqat shu qiymatlardan biri. */
  timeSeconds: z.number().int().refine((v) => (QUIZ_TIME_OPTIONS as readonly number[]).includes(v), "Vaqtni ro‘yxatdan tanlang.").default(20),
  questions: z.array(quizQuestionSchema).min(1, "Kamida bitta savol kerak.").max(QUIZ_LIMITS.maxQuestions, `${QUIZ_LIMITS.maxQuestions} tadan ko'p savol bo'lmasin.`),
});
export type QuizInput = z.infer<typeof quizInputSchema>;
export type QuizQuestionInput = z.infer<typeof quizQuestionSchema>;

/**
 * Jamoaviy xona holati:
 *  - `lobby` — xona ochiq, o'yin boshlanmagan yoki oldingi o'yin tugagan (keyingisini boshlash mumkin);
 *  - `live` — boshlovchi o'yinni boshlagan va u hali tugamagan;
 *  - `ended` — moderator xonani yopgan. Faqat shu holat kirishni yopadi.
 * Holat faqat boshlovchi harakatlaridan kelib chiqadi — vaqtdan emas.
 */
export const QUIZ_SESSION_STATES = ["lobby", "live", "ended"] as const;
export type QuizSessionState = (typeof QUIZ_SESSION_STATES)[number];

export function quizSessionState(session: { startedAt?: string | null; endedAt?: string | null; finishedAt?: string | null }): QuizSessionState {
  if (session.endedAt) return "ended";
  if (session.startedAt && !session.finishedAt) return "live";
  return "lobby";
}

/** Viktorinani ommaga ochish yoki yopish (faqat yaratuvchi). */
export const quizPublishSchema = z.object({ public: z.boolean() });
export type QuizPublishInput = z.infer<typeof quizPublishSchema>;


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
  /** Xona ochilgan vaqt (ma'lumot uchun). */
  startsAt: string;
  /** Holat: kutish, jonli yoki yopilgan. */
  state: QuizSessionState;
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
 * Boshlanmagan xona kutish holatida (kirish mumkin, lekin o'yin yo'q).
 */
export function isQuizSessionLive(session: { startedAt?: string | null; endedAt?: string | null; finishedAt?: string | null }): boolean {
  return quizSessionState(session) === "live";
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

export type QuizJoin = { quizId: string; sessionId: string; startsAt: string; status: QuizSessionState };

export type Quiz = {
  id: string;
  title: string;
  bookId: string | null;
  image: string | null;
  /** Har bir savolga javob vaqti (soniya). */
  timeSeconds: number;
  /** Taxminiy vaqt (daqiqa): savol soniga qarab. */
  minutes: number;
  /** Savollar soni (savollar yopiq bo'lsa ham ma'lum). */
  questionCount: number;
  /**
   * Savollar va javoblar. Yakka yechish ochilmaguncha oddiy foydalanuvchiga BO'SH keladi
   * (jonli o'yin savollarni serverdan oladi); admin/moderatorga har doim to'liq.
   */
  questions: QuizQuestionInput[];
  /** Ommaga ochiqmi (yaratuvchi belgilagan). Yopiq viktorina faqat yaratuvchi/admin uchun ko'rinadi. */
  isPublic: boolean;
  /** Kamida bitta jamoaviy o'yin tugaganmi (natijalar saqlangan). */
  teamDone: boolean;
  /** Hozir yakka (mustaqil) yechish mumkinmi. */
  soloOpen: boolean;
  /** Yakka yechish bu viktorinada umuman mumkinmi (jamoaviy-birinchi yoki eski «jamoaviy va yakka» turi). */
  soloPossible: boolean;
  /** Jonli o'tkazish vaqtlari (boshlanish bo'yicha tartiblangan). */
  sessions: QuizSession[];
  /** Joriy foydalanuvchi shu viktorinani boshqara oladimi (admin — hammasi; moderator — o'zinikini). Ro'yxatda qo'yiladi. */
  canManage?: boolean;
  updatedAt: string;
};

export const quizMinutes = (questionCount: number) => Math.max(1, Math.round(questionCount / 2));


/**
 * Yakka yechish ochiqmi. Yangi viktorinada — faqat kamida bitta jamoaviy o'yin tugagach (javoblar oldindan
 * tarqalmasin). Eski viktorinalar (team_required = 0) o'zining eski qoidasi bilan ishlaydi.
 */
export function quizSoloOpen(quiz: { teamRequired: boolean; legacySoloOpen: boolean; teamDone: boolean }): boolean {
  return quiz.teamRequired ? quiz.teamDone : quiz.legacySoloOpen;
}

/**
 * Jamoaviy o'yin g'oliblari uchun qo'shimcha ball (o'yin ballidan tashqari): 1-, 2- va 3-o'rin.
 * Teng ball bo'lsa, bir xil o'rin egalari bir xil bonusni oladi. Qiymatlar — loyiha sozlamasi.
 */
export const QUIZ_PLACE_BONUS = { 1: 1000, 2: 600, 3: 300 } as const;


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
