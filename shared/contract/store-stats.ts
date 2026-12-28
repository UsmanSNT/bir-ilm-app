/** Do'kon statistikasi (xodimlar) va market umumiy ko'rinishi (Bir Ilm admini). Bekor qilingan buyurtmalar sanalmaydi. */
import { z } from "zod";
import type { ShopStatus } from "./shops";

export const STATS_PERIODS = ["week", "month", "year", "all"] as const;
export type StatsPeriod = (typeof STATS_PERIODS)[number];
export const STATS_PERIOD_LABELS: Record<StatsPeriod, string> = { week: "7 kun", month: "30 kun", year: "12 oy", all: "Hammasi" };
export const statsQuerySchema = z.object({ period: z.enum(STATS_PERIODS).default("month") });
export type StatsQuery = z.infer<typeof statsQuerySchema>;

export type SalesTotals = {
  orders: number;
  /** Sotilgan nusxalar. */
  sold: number;
  /** Buyurtmalar summasi, yetkazish bilan (paneldagi tushum bilan bir xil). */
  revenue: number;
  buyers: number;
};

/** key: kun «2026-10-14» yoki oy «2026-10» (Koreya vaqti). */
export type SalesPoint = { key: string; orders: number; sold: number; revenue: number };

export type ShopBookStat = {
  bookId: string;
  title: string;
  author: string;
  color: string;
  coverUrl: string | null;
  price: number;
  /** Omborda qolgani; null — sanalmaydi. */
  stock: number | null;
  /** Do'kondan o'chirilgan, lekin shu davrda sotilgan. */
  removed: boolean;
  sold: number;
  /** Faqat kitob puli, yetkazishsiz. */
  revenue: number;
  /** Shu davrda kitob haqida chatda so'raganlar (kishi) va savollar soni. */
  askers: number;
  questions: number;
  /** Hozir javonida saqlab turganlar. */
  wishes: number;
};

export type ShopStats = {
  period: StatsPeriod;
  totals: SalesTotals;
  /** Oldingi shunday davr; «Hammasi»da null. */
  previous: SalesTotals | null;
  series: SalesPoint[];
  catalog: {
    /** Sotuvdagi kitoblar (narxi qo'yilgan). */
    listed: number;
    /** Ombordagi jami nusxalar (soni yuritiladiganlari). */
    copies: number;
    soldOut: number;
    /** Narxi qo'yilmagan — xaridorga ko'rinmaydi. */
    hidden: number;
  };
  books: ShopBookStat[];
};

export type MarketShopRow = SalesTotals & {
  id: string;
  slug: string;
  name: string;
  color: string;
  logoUrl: string | null;
  status: ShopStatus;
  books: number;
  /** Xodim javobini kutayotgan yozishmalar. */
  waiting: number;
  /** Ko'rib chiqilmagan shikoyat va murojaatlar. */
  appeals: number;
};

/** «Admin boshqaruvi»: bo'limlar yonidagi sonlar va do'konlar kesimida savdo. */
export type AdminOverview = {
  period: StatsPeriod;
  counts: { pendingShops: number; shopAppeals: number; siteAppeals: number; reportedPosts: number; security: number };
  totals: SalesTotals;
  previous: SalesTotals | null;
  shops: MarketShopRow[];
};
