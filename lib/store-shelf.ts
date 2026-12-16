/**
 * Bozor vitrinasidagi javon («javon qirralari»): qaysi kitoblar turadi va har bir kitobning o'lchamlari.
 * Sof funksiyalar — DOM'ga bog'liq emas, `tests/store-shelf-v1.mjs` da tekshiriladi.
 */

/** Javondagi eng ko'p kitob: telefon kengligida qirralar 24px dan torayib ketmasligi uchun. */
export const SHELF_LIMIT = 8;

export type ShelfBook = { id: string; featured: boolean; reviews: number; rating: number };

const SPINE_MIN_PX = 24;
const SPINE_MAX_PX = 46;
const SPINE_DEFAULT_PX = 30;
const DEPTH_MIN = 0.08;
const DEPTH_MAX = 0.22;
const DEPTH_DEFAULT = 0.12;

/**
 * Avval «tanlov» kitoblari (kelgan tartibda), qolgan joy sharhlar soni, keyin bahosi bo'yicha to'ldiriladi.
 * Admin bitta-ikkita kitobni tanlagan bo'lsa ham javon bo'sh ko'rinmaydi. Kirish massivi o'zgartirilmaydi.
 */
export function pickShelfBooks<T extends ShelfBook>(books: readonly T[], limit: number = SHELF_LIMIT): T[] {
  if (limit <= 0) return [];
  const featured = books.filter((book) => book.featured);
  // Array.prototype.sort barqaror: teng sharh va bahoda kelgan tartib saqlanadi.
  const rest = books.filter((book) => !book.featured).sort((a, b) => b.reviews - a.reviews || b.rating - a.rating);
  return [...featured, ...rest].slice(0, limit);
}

/** Javondagi qirra kengligi (px): qalin kitob kengroq. 24px — WCAG 2.2 bo'yicha eng kichik bosish nishoni. */
export function spineWidth(pages: number): number {
  if (!Number.isFinite(pages) || pages <= 0) return SPINE_DEFAULT_PX;
  return Math.round(Math.min(SPINE_MAX_PX, Math.max(SPINE_MIN_PX, 18 + pages / 22)));
}

/**
 * Qirra balandligi javon balandligiga nisbatan (0.86–1). Kitob id'sidan (FNV-1a) olinadi:
 * bir kitob har safar bir xil bo'yda, javon esa turli bo'yli kitoblar bilan tabiiy ko'rinadi.
 */
export function spineHeight(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (86 + ((hash >>> 0) % 15)) / 100;
}

/** Javondan chiqqan 3D kitob qalinligi — muqova kengligiga nisbatan (0.08–0.22). */
export function bookDepth(pages: number): number {
  if (!Number.isFinite(pages) || pages <= 0) return DEPTH_DEFAULT;
  return Math.round(Math.min(DEPTH_MAX, Math.max(DEPTH_MIN, pages / 2400)) * 1000) / 1000;
}

export type Box = { left: number; top: number; width: number; height: number };
export type PullOffset = { x: number; y: number; scale: number };

/**
 * Javondan chiqish animatsiyasining boshi: 3D kitob tanlangan qirra o'rnida, qirrasi bizga qaragan holda turadi.
 * `from` — javondagi qirra, `to` — 3D kitob joyi (perspektiva shu elementda), `perspective` — CSS `perspective` (px).
 * Kitob 90° burilganda qirrasi tomoshabinga `to.width / 2` yaqinlashadi va perspektiva uni `P / (P - to.width / 2)`
 * marta kattalashtiradi; siljish va o'lcham shu ko'paytuvchiga bo'linadi — qirra javondagi o'rniga aniq tushadi.
 * O'lchab bo'lmasa (yashirin element) — null: kitob animatsiyasiz almashadi.
 */
export function pullOffset(from: Box, to: Box, perspective: number): PullOffset | null {
  if (!(to.width > 0 && to.height > 0 && from.height > 0)) return null;
  const half = to.width / 2;
  const gain = Number.isFinite(perspective) && perspective > half ? perspective / (perspective - half) : 1;
  return {
    x: (from.left + from.width / 2 - (to.left + to.width / 2)) / gain,
    y: (from.top + from.height / 2 - (to.top + to.height / 2)) / gain,
    scale: from.height / to.height / gain,
  };
}
