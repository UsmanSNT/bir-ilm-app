/** Kutubxona: kitoblar, o'qish jarayoni, izohlar va reyting. */
import { z } from "zod";
import { AUDIO_LINK_MAX, normalizeAudioLink } from "./audio-link";
import type { EbookInfo } from "./ebook";
import type { UserRole } from "./roles";

export const LIBRARY_LIMITS = {
  commentBody: 2000,
  maxPages: 5000,
  /** Kitob izohlari: bir sahifadagi va umumiy eng ko'p soni. */
  commentsPageDefault: 30,
  commentsPageMax: 100,
  /** Kitob identifikatori (serverdagi `books.id`) uzunligi chegarasi. */
  bookId: 96,
} as const;

/**
 * Izoh matnini tozalaydi: satr oxirlari birxil (\n), boshqaruv belgilari olib tashlanadi,
 * qatorlar oxiridagi bo'shliqlar va ortiqcha bo'sh qatorlar kesiladi.
 */
export function normalizeCommentBody(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    // Tab va yangi qator qoladi; qolgan boshqaruv belgilari (NUL, ESC, DEL …) olib tashlanadi.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const commentBodySchema = z
  .string()
  .transform(normalizeCommentBody)
  .pipe(
    z
      .string()
      .min(1, "Izoh matni kerak.")
      .max(LIBRARY_LIMITS.commentBody, `Izoh ${LIBRARY_LIMITS.commentBody} belgidan oshmasin.`),
  );

/**
 * Izoh yozish. Muallif ismi mijoz yuborgan qiymatdan OLINMAYDI — serverdagi profil ismi ishlatiladi.
 * Noma'lum maydonlar (masalan, `name`) jimgina e'tiborsiz qoldiriladi.
 */
export const createCommentSchema = z.object({
  body: commentBodySchema,
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

/** Izohni tahrirlash — faqat muallif. */
export const updateCommentSchema = z.object({
  body: commentBodySchema,
});
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;

/** Sahifalash: `before` — shu id'dan oldingi (eskiroq) izohlar. */
export const listCommentsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int("Limit butun son bo'lsin.")
    .min(1)
    .max(LIBRARY_LIMITS.commentsPageMax)
    .default(LIBRARY_LIMITS.commentsPageDefault),
  before: z.coerce.number().int("Kursor butun son bo'lsin.").positive("Kursor musbat bo'lsin.").optional(),
});
export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>;

export const updateProgressSchema = z.object({
  bookId: z.string().trim().min(1).max(96),
  page: z.coerce.number().int().min(0),
  total: z.coerce.number().int().min(1).max(LIBRARY_LIMITS.maxPages),
});

export type UpdateProgressInput = z.infer<typeof updateProgressSchema>;

export type Book = {
  id: string;
  title: string;
  author: string;
  summary: string;
  color: string;
  /** Sahifalar soni; 0 — kiritilmagan (hech qayerda ko'rsatilmaydi). */
  pages: number;
  /** Haftaning kitobi. */
  active: boolean;
  /** Muqova rasmi (yo'q bo'lsa rangli muqova chiziladi). */
  coverUrl: string | null;
  /** Birinchi qism (eski ilova versiyalari uchun); null — audio hali yuklanmagan. */
  audioUrl: string | null;
  /** Barcha qismlar jami. */
  audioSeconds: number;
  audioBytes: number;
  /** Tashqi audio havolasi (YouTube, Telegram...); "" — yo'q. Audio yuklanmaganda «Eshitish» shu manzilga olib boradi. */
  audioLink: string;
  /** Audiokitob qismlari — tartib bilan ketma-ket ijro etiladi. */
  tracks: BookTrack[];
  /** library — suhbat/kutubxona kitobi; store — sotuv uchun alohida mahsulot. */
  kind: BookKind;
  /** Do'kon mahsulotining sotuvchi do'koni; kutubxona kitobida null. */
  shopId: string | null;
  /** Do'kondagi narx (Koreya woni, ₩); 0 — sotuvda emas. Faqat store mahsulotida. */
  price: number;
  /** Do'kon janri. */
  category: string;
  /** Do'kon: chegirma narxi (0 — yo'q), uning oxirgi kuni, ombor (null — hisobsiz), kayfiyat teglari, «Haftaning tanlovi». */
  salePrice: number;
  saleUntil: string | null;
  stock: number | null;
  tags: string[];
  featured: boolean;
  /** Elektron kitob (matn rejimi); null — yuklanmagan. */
  ebook: EbookInfo | null;
  /** «Bir Ilm yo'li» dagi suhbat raqami (shu kitob muhokama qilingan hafta); null — bog'lanmagan. */
  journeyNumber: number | null;
};

export type BookTrack = {
  id: string;
  title: string;
  url: string;
  seconds: number;
  bytes: number;
};

export const BOOK_KINDS = ["library", "store"] as const;
export type BookKind = (typeof BOOK_KINDS)[number];

export const BOOK_LIMITS = {
  title: 160,
  author: 120,
  summary: 2000,
  /** Muqova rasmi: 5 MB. */
  coverBytes: 5 * 1024 * 1024,
  /** Audiokitob: barcha qismlar jami 1 GB. */
  audioBytes: 1024 * 1024 * 1024,
  /** Audiokitob qismlari soni. */
  maxTracks: 50,
  trackTitle: 120,
  /** Bo'laklab yuklashda bitta bo'lak: 8 MB. */
  chunkBytes: 8 * 1024 * 1024,
} as const;

export const createBookSchema = z.object({
  kind: z.enum(BOOK_KINDS).default("library"),
  title: z.string().trim().min(1, "Kitob nomini yozing.").max(BOOK_LIMITS.title),
  author: z.string().trim().min(1, "Muallifni yozing.").max(BOOK_LIMITS.author),
  summary: z.string().trim().max(BOOK_LIMITS.summary).default(""),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Rang #RRGGBB ko'rinishida bo'lsin.").default("#0f4f45"),
  /** Kitobdagi sahifalar soni; kiritilmasa 0 (ko'rsatilmaydi). */
  pages: z.coerce.number().int("Sahifalar soni butun son bo'lsin.").min(0, "Sahifalar soni manfiy bo'lmasin.").max(5000, "Sahifalar soni 5000 dan oshmasin.").default(0),
  /** Audio o'rniga tashqi havola; bo'sh qoldirish mumkin. */
  audioLink: z
    .string()
    .trim()
    .max(AUDIO_LINK_MAX, "Havola juda uzun.")
    .default("")
    .transform((value, ctx) => {
      if (!value) return "";
      const link = normalizeAudioLink(value);
      if (link) return link;
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Havola noto'g'ri. Masalan: https://youtu.be/… yoki https://t.me/…" });
      return z.NEVER;
    }),
  price: z.coerce.number().int("Narx butun wonda bo'lsin.").min(0).max(10_000_000).default(0),
  category: z.string().trim().max(40).default(""),
  /** Do'kon mahsuloti uchun (kutubxona kitobida e'tiborga olinmaydi). */
  salePrice: z.coerce.number().int("Narx butun wonda bo'lsin.").min(0).max(10_000_000).default(0),
  saleUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Sana YYYY-MM-DD ko'rinishida bo'lsin.").nullable().default(null),
  stock: z.coerce.number().int("Nusxa soni butun son bo'lsin.").min(0).max(100_000).nullable().default(null),
  tags: z.array(z.string().trim().min(1).max(30)).max(8, "Teglar 8 tadan oshmasin.").default([]),
  featured: z.boolean().default(false),
  /** Suhbat raqami («Bir Ilm yo'li» haftasi); null — bog'lanmasin. Faqat kutubxona kitobi uchun. */
  journeyNumber: z.number().int("Suhbat raqami butun son bo'lsin.").min(1, "Suhbat raqami 1 dan boshlanadi.").max(100_000).nullable().optional(),
});
export type CreateBookInput = z.infer<typeof createBookSchema>;

export const updateBookSchema = createBookSchema.omit({ kind: true }).partial().extend({ active: z.boolean().optional() });
export type UpdateBookInput = z.infer<typeof updateBookSchema>;

/** Qismlar tartibi va nomlari: ro'yxatdagi tartib — ijro tartibi. */
export const reorderTracksSchema = z.object({
  tracks: z
    .array(z.object({ id: z.string().min(1).max(40), title: z.string().trim().max(BOOK_LIMITS.trackTitle) }))
    .max(BOOK_LIMITS.maxTracks),
});
export type ReorderTracksInput = z.infer<typeof reorderTracksSchema>;

/** Kitob izohi. Muallifning identifikatori (userId) ochiq berilmaydi — faqat `mine`. */
export type BookComment = {
  id: number;
  bookId: string;
  /** Ko'rsatiladigan ism (yozilgan paytdagi profil ismi). */
  name: string;
  body: string;
  createdAt: string;
  /** Tahrirlangan vaqt; null — o'zgartirilmagan. */
  editedAt: string | null;
  /** Muallifning hozirgi roli (moderator/admin belgisi); eski server javobida bo'lmasligi mumkin. */
  role?: UserRole;
  /** So'rovchi shu izohning muallifimi. */
  mine: boolean;
  /** So'rovchi izohni o'chira oladimi (muallif yoki moderator/admin). */
  canDelete: boolean;
};

export type BookCommentPage = {
  /** Eng eskisi birinchi — suhbat tabiiy tartibda o'qiladi. */
  items: BookComment[];
  /** Kitobdagi izohlarning umumiy soni. */
  total: number;
  /** Keyingi (eskiroq) sahifa uchun `before` qiymati; null — boshqa izoh yo'q. */
  nextBefore: number | null;
};

export type ReadingProgress = {
  bookId: string;
  page: number;
  total: number;
  updatedAt: string;
};

export type LeaderboardEntry = {
  id: string;
  name: string;
  pages: number;
  books: number;
  comments: number;
  streak: number;
  score: number;
};
