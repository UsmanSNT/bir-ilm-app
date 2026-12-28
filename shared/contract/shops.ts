/**
 * Kitob bozori: do'konlar (sotuvchilar). Har do'konning o'z vitrinasi, kitoblari, buyurtmalari, chati,
 * sozlamalari va xodimlari bor. Narxlar hamma do'konda Koreya wonida (₩).
 */
import { z } from "zod";
import type { StoreRole } from "./store-manage";

/** Asosiy (platforma) do'koni — bitta do'konli davrdagi barcha ma'lumot shu do'konga tegishli. */
export const MAIN_SHOP_ID = "main";
/** Do'kon id va slug ko'rinishi: kichik lotin harf, raqam, chiziqcha. */
export const SHOP_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
export const SHOP_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;

export const SHOP_STATUSES = ["pending", "active", "suspended", "deleted"] as const;
export type ShopStatus = (typeof SHOP_STATUSES)[number];
export const SHOP_STATUS_LABELS: Record<ShopStatus, string> = {
  pending: "Tasdiq kutilmoqda",
  active: "Faol",
  suspended: "Bloklangan",
  deleted: "O‘chirilgan",
};

/** Vitrinadagi do'kon kartasi. */
export type ShopSummary = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  color: string;
  logoUrl: string | null;
  status: ShopStatus;
  /** Sotuvdagi kitoblar soni. */
  books: number;
  /** Do'kon kitoblarining o'rtacha bahosi (0 — baho yo'q). */
  rating: number;
};

/** Bir Ilm admini ro'yxati: karta + egasi va ochilgan sana. */
export type AdminShop = ShopSummary & { ownerName: string | null; createdAt: string };

/** Do'kon sahifasi: karta + tavsif va yetkazish shartlari. */
export type ShopDetail = ShopSummary & {
  description: string;
  deliveryFee: number;
  freeDeliveryFrom: number;
  deliveryDays: string;
  pickupEnabled: boolean;
  open: boolean;
};

/** Foydalanuvchi xodimi bo'lgan do'kon («Do‘konim»). */
export type MyShop = { id: string; slug: string; name: string; status: ShopStatus; role: StoreRole };

const HEX = /^#[0-9a-fA-F]{6}$/;

export const shopCreateSchema = z.object({
  name: z.string().trim().min(2, "Do‘kon nomini yozing.").max(48),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(SHOP_SLUG_PATTERN, "Manzil: 3–40 belgi, lotin harf, raqam va chiziqcha."),
  tagline: z.string().trim().max(80).default(""),
  description: z.string().trim().max(1200).default(""),
  color: z.string().regex(HEX, "Rang #RRGGBB ko‘rinishida bo‘lsin.").default("#123e32"),
});
export type ShopCreateInput = z.infer<typeof shopCreateSchema>;

export const shopPatchSchema = shopCreateSchema.omit({ slug: true }).partial();
export type ShopPatchInput = z.infer<typeof shopPatchSchema>;

/** Bir Ilm admini: do'kon holatini o'zgartiradi (tasdiqlash, bloklash, o'chirish, tiklash). */
export const shopStatusSchema = z.object({ status: z.enum(SHOP_STATUSES) });
export type ShopStatusInput = z.infer<typeof shopStatusSchema>;

// ── Market bannerlari ───────────────────────────────────────────────

/** Banner ko'rinishi: kitoblar yelpig'ichi, bitta kitob narxi bilan, faqat rasm va matn. */
export const BANNER_LAYOUTS = ["books", "spotlight", "image"] as const;
export type BannerLayout = (typeof BANNER_LAYOUTS)[number];
export const BANNER_LAYOUT_LABELS: Record<BannerLayout, string> = {
  books: "Kitoblar",
  spotlight: "Bitta kitob",
  image: "Faqat rasm",
};
export const BANNER_LIMITS = { perShop: 5, books: 3, title: 60, text: 140, imageBytes: 6 * 1024 * 1024 } as const;

export type ShopBanner = {
  id: number;
  shopId: string;
  shopSlug: string;
  shopName: string;
  color: string;
  title: string;
  text: string;
  layout: BannerLayout;
  bookIds: string[];
  /** Fon rasmi; null — do'kon rangi. */
  imageUrl: string | null;
  active: boolean;
  /** Market admini yashirgan: do'kon yoqqan bo'lsa ham marketda chiqmaydi. */
  hidden: boolean;
};

export const bannerSchema = z.object({
  title: z.string().trim().min(2, "Banner sarlavhasini yozing.").max(BANNER_LIMITS.title),
  text: z.string().trim().max(BANNER_LIMITS.text).default(""),
  layout: z.enum(BANNER_LAYOUTS).default("books"),
  bookIds: z.array(z.string().trim().min(1).max(128)).max(BANNER_LIMITS.books, `Ko‘pi bilan ${BANNER_LIMITS.books} ta kitob.`).default([]),
  active: z.boolean().default(true),
});
export type BannerInput = z.infer<typeof bannerSchema>;

/**
 * Market tepasidagi slayd: do'kon banneri (`shop`) yoki marketning o'ziniki. `new`, `sale`, `open` — tayyor slaydlar
 * (o'chirilmaydi, faqat yashiriladi); kitob tanlanmasa yangi yoki chegirmadagi kitoblar o'zi chiqadi.
 */
export type MarketSlideSource = "shop" | "custom" | "new" | "sale" | "open";
export type MarketSlide = Omit<ShopBanner, "shopId" | "shopSlug" | "shopName"> & {
  /** Ikki jadval uchun yagona kalit: `b<id>` — do'kon banneri, `m<id>` — market slaydi. */
  key: string;
  source: MarketSlideSource;
  /** Tugma olib boradigan do'kon; null — marketning o'zi. */
  shopId: string | null;
  shopSlug: string | null;
  shopName: string | null;
};
/** Market admini ko'rinishi: `shown` — hozir xaridorga ko'rinadi (yoqilgan, yashirilmagan, do'koni faol, chegaraga sig'adi). */
export type AdminMarketSlide = MarketSlide & { shown: boolean };

export const MARKET_SLIDE_KEY = /^[bm][1-9]\d{0,9}$/;
/** Market admini qo'shadigan slaydlar chegarasi (tayyor slaydlardan tashqari). */
export const MARKET_CUSTOM_LIMIT = 10;

/** Market slaydi: banner kabi, lekin istalgan do'kon kitoblari va ixtiyoriy do'kon havolasi bilan. */
export const marketSlideSchema = bannerSchema.extend({ shopId: z.string().trim().min(1).max(64).nullable().default(null) });
export type MarketSlideInput = z.infer<typeof marketSlideSchema>;
export const marketVisibilitySchema = z.object({ visible: z.boolean() });
export type MarketVisibilityInput = z.infer<typeof marketVisibilitySchema>;
export const marketOrderSchema = z.object({ keys: z.array(z.string().regex(MARKET_SLIDE_KEY)).min(1).max(500) });
export type MarketOrderInput = z.infer<typeof marketOrderSchema>;
