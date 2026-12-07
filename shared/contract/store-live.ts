/**
 * Do'kon chatining jonli yangilanishi (WebSocket, jonli suhbat serveri bilan bir port).
 * Server faqat «o'zgardi» belgisini yuboradi (xabar matnisiz); mijoz ma'lumotni HTTP orqali qayta oladi.
 * Ulanish bo'lmasa mijoz sekin so'rovga (polling) qaytadi — chat baribir ishlaydi.
 */
export type StoreLiveClientMessage = { type: "st:watch"; token: string } | { type: "st:unwatch" };

export type StoreLiveServerMessage =
  /** Kuzatish boshlandi. `staff` — do'kon xodimi sifatida (barcha yozishmalar). */
  | { type: "st:ready"; staff: boolean }
  /** Yozishmalar o'zgardi: yangi xabar, o'qildi belgisi, holat, biriktirish. Xaridorga faqat o'zining id si keladi. */
  | { type: "st:changed"; userIds: string[]; orderIds: string[] }
  /** Kuzatib bo'lmaydi (hisobga kirilmagan): qayta ulanishning foydasi yo'q. */
  | { type: "st:denied"; message: string };

/** Ulanish bor paytda ham kamdan-kam tekshiruv (ehtiyot uchun) va ulanish yo'q paytdagi so'rov oralig'i. */
export const STORE_LIVE_POLL_MS = { live: 60_000, fallback: 8_000 } as const;
