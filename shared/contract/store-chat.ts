/** Do'kon chati (xodimlar tomoni): umumiy qutisi, filtrlar, chek tekshiruvi, biriktirish va boshqaruv paneli. */
import { z } from "zod";
import type { OrderStatus } from "./store";

/** Yozishma kaliti: `general:<xaridor>` yoki `order:<buyurtma>`. */
export type ConversationKey = `general:${string}` | `order:${string}`;

export const ADMIN_INBOX_FILTERS = ["new", "payment", "mine", "open", "resolved"] as const;
export type AdminInboxFilter = (typeof ADMIN_INBOX_FILTERS)[number];
export const ADMIN_INBOX_LABELS: Record<AdminInboxFilter, string> = {
  new: "Yangi",
  payment: "To‘lov tekshiruvi",
  mine: "Mening",
  open: "Ochiq",
  resolved: "Hal qilingan",
};

export type AdminConversation = {
  key: ConversationKey;
  kind: "general" | "order";
  userId: string;
  /** Kim: buyurtma yozishmasida — buyurtmadagi ism-familya (qadoqqa yoziladigan), umumiyda — hisob nomi. */
  name: string;
  orderId: string | null;
  orderStatus: OrderStatus | null;
  /** Buyurtma summasi (umumiy savolda null). */
  orderTotal: number | null;
  /** Umumiy savol qaysi kitob haqida boshlangan (oxirgi kitobli xabar). */
  bookTitle: string | null;
  preview: string;
  lastAt: string;
  unread: number;
  assigneeId: string | null;
  assigneeName: string | null;
  resolved: boolean;
  /** Chek kelgan, hali tekshirilmagan. */
  receiptPending: boolean;
  /** AI maslahatchidan o'tgan savol bor. */
  fromAi: boolean;
  /** So'nggi xabar kimdan: xaridor, xodim yoki ish vaqtidan tashqari avtojavob (null — xabar yo'q). */
  lastBy: "buyer" | "staff" | "auto" | null;
  /** Hal qilinmagan va so'nggi so'z xaridorniki (yoki faqat avtojavob berilgan) — javob kutmoqda. */
  waiting: boolean;
  /** Xodimning o'zi xaridor sifatida yozgan yozishma: unga shu yerdan yozilgan javob o'ziga boradi. */
  self: boolean;
};

export type AdminInbox = { items: AdminConversation[]; counts: Record<AdminInboxFilter, number> };

const userId = z.string().trim().min(1).max(96);
const orderId = z.string().trim().min(1).max(64);

/** Yozishmani tanlash: umumiy (faqat userId) yoki buyurtma (orderId ham). */
export const conversationRefSchema = z.object({ userId, orderId: orderId.optional() });
export type ConversationRef = z.infer<typeof conversationRefSchema>;

export const conversationPatchSchema = conversationRefSchema.extend({
  /** null — biriktirishni olib tashlash. */
  assigneeId: z.union([userId, z.null()]).optional(),
  resolved: z.boolean().optional(),
});
export type ConversationPatch = z.infer<typeof conversationPatchSchema>;

export const receiptDecisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(300).default(""),
});
export type ReceiptDecision = z.infer<typeof receiptDecisionSchema>;

export const DASHBOARD_PERIODS = ["today", "week", "month"] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

export type StoreDashboard = {
  period: DashboardPeriod;
  newOrders: number;
  /** Tushum: bekor qilinmagan buyurtmalar jami (davr ichida). */
  revenue: number;
  receiptsPending: number;
  unanswered: number;
  /** 1 soatdan beri javobsiz yozishmalar. */
  waitingHour: number;
  /** Tugayotgan kitoblar (omborda 1–2 ta) va tugaganlari. */
  lowStock: number;
  topBooks: { bookId: string; title: string; color: string; coverUrl: string | null; qty: number; revenue: number }[];
};

/** Belgilar uchun yengil hisob: yangi buyurtmalar, o'qilmagan xabarlar, tekshirilmagan cheklar. */
export type StoreAttention = { orders: number; chats: number; receipts: number; total: number };
