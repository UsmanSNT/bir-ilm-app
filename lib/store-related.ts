/**
 * Kitob sahifasidagi tavsiyalar va ro'yxat tartibi. Sof funksiyalar, `tests/store-related.mjs` da tekshiriladi.
 */
export type RelatedBook = { id: string; author: string; category: string; tags: string[]; shopId: string; stock: number | null; reviews: number; rating: number };

const available = (book: Pick<RelatedBook, "stock">) => book.stock === null || book.stock > 0;

/** Tugagan kitoblar oxirida; qolganlarining tartibi o'zgarmaydi. Kirish massivi o'zgartirilmaydi. */
export function availableFirst<T extends Pick<RelatedBook, "stock">>(books: readonly T[]): T[] {
  return [...books.filter(available), ...books.filter((b) => !available(b))];
}

const words = (text: string) => text.toLocaleLowerCase().split(/[,;]+/).map((w) => w.trim()).filter(Boolean);

/** Janr va muallif — kuchli, umumiy teg — kuchsiz belgi. «Tarix» va «Tarix, jamyat» ham bitta janr oilasi. */
function score(a: RelatedBook, b: RelatedBook): number {
  const shared = (x: string[], y: string[]) => x.filter((w) => y.includes(w)).length;
  return (shared(words(a.category), words(b.category)) ? 3 : 0)
    + (shared(words(a.author), words(b.author)) ? 4 : 0)
    + shared(a.tags, b.tags);
}

/**
 * `similar` — janri, muallifi yoki tegi mos kitoblar (eng yaqini birinchi), `others` — qolganlari (mashhurlari birinchi).
 * Ikkalasida ham tugagan kitoblar oxirida; bitta kitob ikki joyda chiqmaydi.
 */
export function relatedBooks<T extends RelatedBook>(book: T, all: readonly T[], limit = 5): { similar: T[]; others: T[] } {
  const rest = all.filter((b) => b.id !== book.id).sort((a, b) => b.reviews - a.reviews || b.rating - a.rating);
  const ranked = rest.map((b) => ({ b, s: score(book, b) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).map((r) => r.b);
  const similar = availableFirst(ranked).slice(0, limit);
  const taken = new Set(similar.map((b) => b.id));
  return { similar, others: availableFirst(rest.filter((b) => !taken.has(b.id))) };
}
