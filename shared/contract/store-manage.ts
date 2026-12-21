/**
 * Book Store boshqaruvi: xodimlar va rollar, do'kon sozlamalari, xaridor profili, manzillar va «Javonim».
 * Hammasi Bir Ilm'dan alohida: faqat login umumiy, rollar va sozlamalar bir-biriga bog'liq emas.
 */
import { z } from "zod";
import type { MyShop } from "./shops";
import { normalizePhone, normalizeTelegram, PHONE_PATTERN, STORE_LIMITS, TELEGRAM_PATTERN } from "./store";

// ── Xodimlar va rollar ──────────────────────────────────────────────

export const STORE_ROLES = ["owner", "manager", "operator"] as const;
export type StoreRole = (typeof STORE_ROLES)[number];
export const STORE_ROLE_LABELS: Record<StoreRole, string> = { owner: "Do‘kon egasi", manager: "Menejer", operator: "Operator" };

/** Kim nima qila oladi. Bir Ilm roli (admin/moderator) bu yerda hisobga olinmaydi. */
export const STORE_CAPABILITIES = {
  orders: ["owner", "manager", "operator"],
  chat: ["owner", "manager", "operator"],
  books: ["owner", "manager"],
  settings: ["owner", "manager"],
  staff: ["owner"],
} as const satisfies Record<string, readonly StoreRole[]>;
export type StoreCapability = keyof typeof STORE_CAPABILITIES;

export const storeCan = (role: StoreRole | null | undefined, capability: StoreCapability): boolean =>
  role != null && (STORE_CAPABILITIES[capability] as readonly StoreRole[]).includes(role);

/** Joriy foydalanuvchining do'kondagi o'rni. `role: null` — oddiy xaridor. */
export type StoreMe = {
  /** `role` va `can` qaysi do'konga tegishli (so'rovdagi `?shop=`, yo'q bo'lsa — birinchi do'koni yoki asosiy). */
  shopId: string;
  role: StoreRole | null;
  can: Record<StoreCapability, boolean>;
  /** Foydalanuvchi xodimi bo'lgan barcha do'konlar («Do‘konim»). */
  shops: MyShop[];
};

export type StoreStaffMember = { userId: string; name: string; username: string | null; role: StoreRole; createdAt: string };
/** Xodim qo'shish uchun topilgan foydalanuvchi. */
export type StoreStaffCandidate = { userId: string; name: string; username: string | null; role: StoreRole | null };

export const staffSchema = z.object({ userId: z.string().trim().min(1).max(96), role: z.enum(STORE_ROLES) });
export type StaffInput = z.infer<typeof staffSchema>;

// ── Do'kon sozlamalari ──────────────────────────────────────────────

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const won = z.coerce.number().int("Summa butun wonda bo‘lsin.").min(0).max(STORE_LIMITS.maxPrice);

export const storeSettingsSchema = z.object({
  bankName: z.string().trim().max(80),
  accountNumber: z.string().trim().max(64),
  accountHolder: z.string().trim().max(80),
  paymentNote: z.string().trim().max(300),
  deliveryFee: won,
  freeDeliveryFrom: won,
  deliveryDays: z.string().trim().max(40),
  pickupEnabled: z.boolean(),
  pickupAddress: z.string().trim().max(STORE_LIMITS.address),
  workStart: z.string().regex(TIME, "Vaqt SS:DD ko‘rinishida bo‘lsin."),
  workEnd: z.string().regex(TIME, "Vaqt SS:DD ko‘rinishida bo‘lsin."),
  autoReply: z.boolean(),
  autoReplyText: z.string().trim().max(500),
});
export type StoreSettings = z.infer<typeof storeSettingsSchema>;

/** Xaridorga ko'rinadigan qism (rekvizitlarsiz). `open` — hozir ish vaqtimi (Seul vaqti). */
export type StorePublicSettings = Pick<StoreSettings, "deliveryFee" | "freeDeliveryFrom" | "deliveryDays" | "pickupEnabled" | "pickupAddress" | "workStart" | "workEnd"> & {
  open: boolean;
};

export const STORE_TIMEZONE = "Asia/Seoul";

/** Seul vaqti bo'yicha soat:daqiqa ("HH:MM"). */
export function storeClock(now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: STORE_TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
}

/** Seul vaqti bo'yicha bugungi sana ("YYYY-MM-DD"). */
export function storeToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Ish vaqtimi: tun bo'ylab (masalan 20:00–02:00) ham to'g'ri hisoblanadi. Boshlanish = tugash — kun bo'yi ochiq. */
export function isWorkingTime(start: string, end: string, now = new Date()): boolean {
  if (start === end) return true;
  const clock = storeClock(now);
  return start < end ? clock >= start && clock < end : clock >= start || clock < end;
}

/** Yetkazish narxi: o'zi olib ketsa — bepul; chegaradan oshsa — bepul. */
export function deliveryFeeFor(settings: Pick<StoreSettings, "deliveryFee" | "freeDeliveryFrom">, itemsTotal: number, delivery: OrderDelivery): number {
  if (delivery === "pickup") return 0;
  if (settings.freeDeliveryFrom > 0 && itemsTotal >= settings.freeDeliveryFrom) return 0;
  return settings.deliveryFee;
}

export const ORDER_DELIVERIES = ["post", "pickup"] as const;
export type OrderDelivery = (typeof ORDER_DELIVERIES)[number];
export const DELIVERY_LABELS: Record<OrderDelivery, string> = { post: "Pochta orqali", pickup: "O‘zingiz olib ketasiz" };

// ── Tezkor javoblar ─────────────────────────────────────────────────

export const quickReplySchema = z.object({
  title: z.string().trim().min(1, "Nomini yozing.").max(40),
  body: z.string().trim().min(1, "Matnini yozing.").max(STORE_LIMITS.chatBody),
});
export type QuickReplyInput = z.infer<typeof quickReplySchema>;
export type QuickReply = QuickReplyInput & { id: number };

// ── Xaridor profili va bildirishnomalar ─────────────────────────────

export const storePrefsSchema = z.object({
  notifyOrders: z.boolean(),
  notifyReplies: z.boolean(),
  notifyPromos: z.boolean(),
  notifyRestock: z.boolean(),
});
export type StorePrefs = z.infer<typeof storePrefsSchema>;
export const DEFAULT_STORE_PREFS: StorePrefs = { notifyOrders: true, notifyReplies: true, notifyPromos: false, notifyRestock: true };

// ── Manzillar ───────────────────────────────────────────────────────

export const STORE_ADDRESS_LIMIT = 10;
export const addressSchema = z.object({
  label: z.string().trim().max(30).default(""),
  address: z.string().trim().min(8, "Manzilni to‘liqroq yozing.").max(STORE_LIMITS.address),
  isDefault: z.boolean().default(false),
});
export type AddressInput = z.infer<typeof addressSchema>;
export const addressPatchSchema = addressSchema.partial();
export type AddressPatch = z.infer<typeof addressPatchSchema>;
export type StoreAddress = { id: number; label: string; address: string; isDefault: boolean };

// ── Javonim ─────────────────────────────────────────────────────────

export const wishlistSchema = z.object({
  bookId: z.string().trim().min(1).max(96),
  saved: z.boolean(),
  /** Kitob tugagan bo'lsa — kelganda xabar berish. */
  notify: z.boolean().optional(),
});
export type WishlistInput = z.infer<typeof wishlistSchema>;
/** Saqlangan kitob. Narx tushgani `priceAtSave` ni kitobning joriy narxi bilan solishtirib bilinadi. */
export type WishlistItem = { bookId: string; notify: boolean; priceAtSave: number; savedAt: string };

// ── Yordamchi: telefon va Telegram (profil uchun) ───────────────────

export const optionalPhone = z
  .string()
  .trim()
  .transform((v) => (v ? normalizePhone(v) : ""))
  .pipe(z.string().refine((v) => v === "" || PHONE_PATTERN.test(v), "Telefon +998… yoki +82… ko‘rinishida bo‘lsin."));
export const optionalTelegram = z
  .string()
  .transform(normalizeTelegram)
  .pipe(z.string().refine((v) => v === "" || TELEGRAM_PATTERN.test(v), "Telegram nomi: @nom (5–32 belgi: harf, raqam, _)."));
