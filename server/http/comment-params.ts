/** Kitob izohlari marshrutlari uchun URL parametrlarini tekshirish. */
import { notFound } from "./errors";
import { LIBRARY_LIMITS } from "@/shared/contract";

/** Kitob identifikatori; bo'sh yoki juda uzun bo'lsa kitob topilmagan deyiladi. */
export function bookIdFrom(params: Record<string, string>): string {
  const id = params.id ?? "";
  if (!id || id.length > LIBRARY_LIMITS.bookId) throw notFound("Kitob topilmadi.");
  return id;
}

/** Izoh identifikatori: faqat musbat butun son. Boshqacha bo'lsa izoh topilmagan. */
export function commentIdFrom(params: Record<string, string>): number {
  const raw = params.commentId ?? "";
  if (!/^[1-9]\d{0,15}$/.test(raw)) throw notFound("Izoh topilmadi.");
  return Number(raw);
}
