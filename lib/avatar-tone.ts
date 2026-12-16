/**
 * Izoh va sharhlardagi avatar foni: ism bo'yicha tanlanadi — bir xil ism har doim bir xil rangda
 * (foydalanuvchi identifikatori ishlatilmaydi va ochilmaydi). Har bir fon oq harf bilan kamida 4.5:1 kontrastli.
 */
export const AVATAR_TONES = ["#2c4398", "#0d7a79", "#8a6511", "#9c2f26"] as const;

export function avatarTone(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

/** Avatardagi harf: ismning birinchi belgisi (bo'sh ism — «K», kitobxon). */
export function avatarLetter(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "K";
}
