/** Foydalanuvchi xavfsizligi: hisobni o'chirish, kitobxonni bloklash va ustidan shikoyat (Google Play talablari ham). */
import { z } from "zod";

export const deleteAccountSchema = z.object({
  /** Qaytarib bo'lmasligini tushungani: tasodifiy so'rov hisobni o'chirmasin. */
  confirm: z.literal(true),
  /** Hisobda parol bo'lsa — majburiy. */
  password: z.string().max(200).default(""),
  /** Ikki bosqichli himoya yoqilgan bo'lsa — majburiy. */
  code: z.string().max(200).default(""),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

export const blockUserSchema = z.object({ userId: z.string().min(1).max(80), blocked: z.boolean() });
export type BlockUserInput = z.infer<typeof blockUserSchema>;
export type BlockedUser = { id: string; name: string; avatarUrl: string | null };

/** Nimaning ustidan shikoyat. Muallif serverda topiladi: kitob izohi va sharhida mijoz uni bilmaydi. */
export const REPORT_TARGETS = ["user", "talk", "reply", "bookComment", "review"] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export const REPORT_LIMITS = { reason: 300, perDay: 20 } as const;
export const reportSchema = z.object({
  target: z.enum(REPORT_TARGETS),
  /** user va talk — kitobxon ID si; qolganlarida — yozuv ID si. */
  id: z.string().min(1).max(80),
  reason: z.string().trim().max(REPORT_LIMITS.reason).default(""),
  /** Shikoyat bilan birga muallifni bloklash. */
  block: z.boolean().default(false),
});
export type ReportInput = z.infer<typeof reportSchema>;
