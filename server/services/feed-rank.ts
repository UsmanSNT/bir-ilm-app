/**
 * Gurung lentasini «ommabop» tartibda saralash.
 *
 * Ball = (yurakcha + 2 × izoh + 0.1 × ko'rish + 1) / (yosh_soat + 2) ^ GRAVITY
 *  - izoh yurakchadan qimmatroq: suhbat boshlagan post ko'proq ko'tariladi;
 *  - ko'rish kuchsiz signal (aylantirib o'tib ketish ham ko'rish), shuning uchun kichik vazn;
 *  - vaqt o'tishi bilan ball kamayadi: yangi faol post eski mashhur postdan yuqoriga chiqa oladi.
 * Sof funksiya: ma'lumotlar bazasiga tegmaydi, shuning uchun alohida test qilinadi.
 */
export type HotCandidate = {
  id: string;
  /** SQLite CURRENT_TIMESTAMP (UTC, "YYYY-MM-DD HH:MM:SS") yoki ISO satr. */
  createdAt: string;
  likes: number;
  comments: number;
  views: number;
};

export const HOT_WEIGHTS = { like: 1, comment: 2, view: 0.1 } as const;
// 1.0 — sekin so'nish: kichik jamoada kunlik muhokama qilingan post bir kun davomida tepada tura oladi
// (1.4 da 20 soatlik faol post yangi, hech kim ko'rmagan postdan pastga tushib qolardi).
export const HOT_GRAVITY = 1.0;
/** Saralanadigan eng yangi postlar soni: undan eskilari lentaga kirmaydi. */
export const HOT_POOL = 1000;
export const FEED_PAGE = 20;

function createdMs(value: string, nowMs: number): number {
  const iso = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : nowMs;
}

export function hotScore(item: HotCandidate, nowMs: number): number {
  const ageHours = Math.max(0, (nowMs - createdMs(item.createdAt, nowMs)) / 3_600_000);
  const engagement =
    item.likes * HOT_WEIGHTS.like + item.comments * HOT_WEIGHTS.comment + item.views * HOT_WEIGHTS.view;
  return (engagement + 1) / Math.pow(ageHours + 2, HOT_GRAVITY);
}

/** Ball bo'yicha kamayish tartibida; teng ballda yangirog'i oldinda. Asl massiv o'zgarmaydi. */
export function rankHot<T extends HotCandidate>(items: readonly T[], nowMs: number): T[] {
  const scored = items.map((item) => ({ item, score: hotScore(item, nowMs), at: createdMs(item.createdAt, nowMs) }));
  scored.sort((a, b) => b.score - a.score || b.at - a.at || (a.item.id < b.item.id ? 1 : -1));
  return scored.map((entry) => entry.item);
}

/** `offset` so'rov parametridan xavfsiz butun son: 0..HOT_POOL. */
export function parseOffset(raw: string | null): number {
  const value = Number.parseInt(raw ?? "0", 10);
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(value, HOT_POOL);
}
