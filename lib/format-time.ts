/** Serverdan keladigan vaqt (SQLite `CURRENT_TIMESTAMP` — UTC, yoki ISO) → millisekund. */
export function parseServerTime(value: string): number {
  const iso = value.includes("T") ? value : value.replace(" ", "T");
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(iso);
  return new Date(hasZone ? iso : `${iso}Z`).getTime();
}

/** Oy qisqartmalari (talk-format bilan bir xil). */
export const MONTHS_UZ = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sent", "okt", "noy", "dek"] as const;

/**
 * Izoh vaqti: yaqinda bo'lsa «5 daqiqa oldin», bir kundan keyin «13-okt».
 * Brauzerning "uz" lokali sanani noto'g'ri chiqarishi mumkin, shuning uchun oylar qo'lda.
 */
export function relativeTimeUz(value: string, now: number = Date.now()): string {
  const when = parseServerTime(value);
  if (Number.isNaN(when)) return "";
  const minutes = Math.max(0, Math.round((now - when) / 60_000));
  if (minutes <= 1) return "Hozirgina";
  if (minutes < 60) return `${minutes} daqiqa oldin`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} soat oldin`;
  const date = new Date(when);
  return `${date.getDate()}-${MONTHS_UZ[date.getMonth()]}`;
}
