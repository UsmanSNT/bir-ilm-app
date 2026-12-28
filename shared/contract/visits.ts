/** Tashriflar statistikasi shartnomasi. */
import { z } from "zod";

/** Hisoblanadigan bo'limlar: faqat shu ro'yxat qabul qilinadi (begona matn bazaga tushmasin). */
export const VISIT_SECTION_LABELS = {
  home: "Bosh sahifa",
  community: "Gurung",
  shelf: "Javon",
  talks: "Suhbatlar",
  profile: "Profil",
  about: "Biz haqimizda",
  leaders: "Faollar",
  admin: "Admin boshqaruvi",
  "store-home": "Do‘kon: bosh sahifa",
  "store-catalog": "Do‘kon: market",
  "store-book": "Do‘kon: kitob sahifasi",
  "store-shops": "Do‘kon: do‘konlar",
  "store-cart": "Do‘kon: savat",
  "store-checkout": "Do‘kon: rasmiylashtirish",
  "store-orders": "Do‘kon: buyurtmalar",
  "store-chat": "Do‘kon: chat",
  "store-account": "Do‘kon: hisobim",
  "store-admin": "Do‘kon: boshqaruv",
} as const;
export type VisitSection = keyof typeof VISIT_SECTION_LABELS;
export const VISIT_SECTIONS = Object.keys(VISIT_SECTION_LABELS) as [VisitSection, ...VisitSection[]];

/** Shuncha tanaffusdan keyingi kirish — yangi tashrif. */
export const VISIT_IDLE_MS = 30 * 60 * 1000;

export const recordVisitSchema = z.object({
  visitorId: z.string().uuid(),
  section: z.enum(VISIT_SECTIONS),
  /** `document.referrer` — serverda faqat domeni saqlanadi. */
  referrer: z.string().max(2000).default(""),
});
export type RecordVisitInput = z.infer<typeof recordVisitSchema>;

export const VISIT_PERIODS = ["today", "week", "month", "quarter"] as const;
export type VisitPeriod = (typeof VISIT_PERIODS)[number];
export const VISIT_PERIOD_LABELS: Record<VisitPeriod, string> = { today: "Bugun", week: "7 kun", month: "30 kun", quarter: "90 kun" };
export const visitStatsQuerySchema = z.object({ period: z.enum(VISIT_PERIODS).default("week") });
export type VisitStatsQuery = z.infer<typeof visitStatsQuerySchema>;

export type VisitTotals = {
  visits: number;
  /** Takrorlanmas qurilmalar. */
  visitors: number;
  views: number;
  /** Shu davrda birinchi marta kelgan qurilmalar. */
  newVisitors: number;
  /** Hisobiga kirgan holdagi tashriflar. */
  signedIn: number;
};
export type VisitShare = { key: string; count: number };

export type VisitStats = {
  period: VisitPeriod;
  totals: VisitTotals;
  /** Oldingi shunday davr (solishtirish uchun). */
  previous: VisitTotals;
  /** So'nggi 30 daqiqada faol qurilmalar. */
  activeNow: number;
  /** «Bugun» — soatlar (HH), boshqalarda — kunlar (YYYY-MM-DD); Koreya vaqti. Bo'sh oraliqlar 0. */
  series: { key: string; visits: number; visitors: number }[];
  sections: VisitShare[];
  sources: VisitShare[];
  devices: VisitShare[];
  browsers: VisitShare[];
  systems: VisitShare[];
  /** Oxirgi tashriflar. */
  recent: { id: number; name: string | null; startedAt: string; views: number; device: string; browser: string; os: string; source: string }[];
};
