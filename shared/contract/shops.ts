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

export const SHOP_STATUSES = ["pending", "active", "suspended"] as const;
export type ShopStatus = (typeof SHOP_STATUSES)[number];
export const SHOP_STATUS_LABELS: Record<ShopStatus, string> = {
  pending: "Tasdiq kutilmoqda",
  active: "Faol",
  suspended: "To‘xtatilgan",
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

/** Bir Ilm admini: do'kon holatini o'zgartiradi (arizani tasdiqlash, to'xtatish). */
export const shopStatusSchema = z.object({ status: z.enum(SHOP_STATUSES) });
export type ShopStatusInput = z.infer<typeof shopStatusSchema>;
