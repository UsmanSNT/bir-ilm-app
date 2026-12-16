/**
 * Bozor vitrinasidagi javon: qaysi kitoblar turadi va qirra o'lchamlari.
 * Ishga tushirish: `node --experimental-strip-types tests/store-shelf-v1.mjs`
 */
import assert from "node:assert/strict";
import { SHELF_LIMIT, bookDepth, pickShelfBooks, pullOffset, spineHeight, spineWidth } from "../lib/store-shelf.ts";

const book = (id, extra = {}) => ({ id, featured: false, reviews: 0, rating: 0, ...extra });
const ids = (list) => list.map((b) => b.id);

// Tanlov kitoblari birinchi (kelgan tartibda); qolgan joy sharhlar soni, keyin baho bo'yicha.
{
  const books = [
    book("a", { reviews: 5 }),
    book("f1", { featured: true }),
    book("b", { reviews: 9, rating: 3 }),
    book("c", { reviews: 9, rating: 4.5 }),
    book("f2", { featured: true, reviews: 1 }),
    book("d"),
  ];
  const before = structuredClone(books);
  assert.deepEqual(ids(pickShelfBooks(books)), ["f1", "f2", "c", "b", "a", "d"]);
  assert.deepEqual(books, before, "kirish massivi o'zgarmasligi kerak");
  assert.deepEqual(ids(pickShelfBooks(books, 3)), ["f1", "f2", "c"]);
  assert.deepEqual(pickShelfBooks(books, 0), []);
  assert.deepEqual(pickShelfBooks([]), []);
}

// Teng sharh va bahoda kelgan tartib saqlanadi.
assert.deepEqual(ids(pickShelfBooks([book("x", { reviews: 2, rating: 4 }), book("y", { reviews: 2, rating: 4 })])), ["x", "y"]);

// Ko'p kitob: limitdan oshmaydi, takrorlanmaydi, eng ko'p sharhli birinchi.
{
  const many = Array.from({ length: 20 }, (_, i) => book(`k${i}`, { reviews: i }));
  const picked = pickShelfBooks(many);
  assert.equal(picked.length, SHELF_LIMIT);
  assert.equal(new Set(ids(picked)).size, SHELF_LIMIT);
  assert.equal(picked[0].id, "k19");
}

// Qirra kengligi: butun son, 24–46px; qalin kitob kengroq; noma'lum sahifa soni — o'rtacha 30px.
for (const pages of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(spineWidth(pages), 30, `pages=${pages}`);
for (const pages of [1, 50, 120, 300, 480, 600, 2000, 100000]) {
  const width = spineWidth(pages);
  assert.ok(Number.isInteger(width) && width >= 24 && width <= 46, `pages=${pages} → ${width}`);
}
assert.equal(spineWidth(10), 24);
assert.equal(spineWidth(100000), 46);
assert.ok(spineWidth(600) > spineWidth(200));

// Qirra balandligi: 0.86–1; bir id — har doim bir xil; turli id'larda xilma-xil.
{
  const heights = new Set();
  for (let i = 0; i < 200; i++) {
    const id = `book_${i}`;
    const height = spineHeight(id);
    assert.ok(height >= 0.86 && height <= 1, `${id} → ${height}`);
    assert.equal(height, spineHeight(id));
    heights.add(height);
  }
  assert.ok(heights.size >= 10, `balandliklar xilma-xil bo'lishi kerak: ${heights.size}`);
  assert.ok(spineHeight("") >= 0.86 && spineHeight("") <= 1);
}

// 3D qalinlik: 0.08–0.22; noma'lum sahifa soni — 0.12.
assert.equal(bookDepth(0), 0.12);
assert.equal(bookDepth(Number.NaN), 0.12);
assert.equal(bookDepth(10), 0.08);
assert.equal(bookDepth(300), 0.125);
assert.equal(bookDepth(100000), 0.22);

// Javondan chiqish boshi: perspektiva kattalashtirishi hisobga olinadi, o'lchab bo'lmasa null.
{
  const to = { left: 100, top: 100, width: 120, height: 180 };
  const spine = { left: 300, top: 400, width: 30, height: 140 };
  // Perspektivasiz (yoki «none» → NaN): oddiy markazlar farqi va bo'y nisbati.
  const flat = pullOffset(spine, to, Number.NaN);
  assert.deepEqual(flat, { x: 155, y: 280, scale: 140 / 180 });
  // P = 900, to.width/2 = 60 → kattalashish 900/840; proyeksiya qilinganda aynan javondagi o'ringa tushadi.
  const gain = 900 / 840;
  const deep = pullOffset(spine, to, 900);
  assert.ok(Math.abs(deep.x * gain - 155) < 1e-9 && Math.abs(deep.y * gain - 280) < 1e-9);
  assert.ok(Math.abs(deep.scale * gain - 140 / 180) < 1e-9);
  // Perspektiva juda kichik (qirra kuzatuvchi orqasida qoladi) — kattalashish hisobga olinmaydi.
  assert.deepEqual(pullOffset(spine, to, 50), flat);
  assert.equal(pullOffset(spine, { ...to, width: 0, height: 0 }, 900), null);
  assert.equal(pullOffset({ ...spine, height: 0 }, to, 900), null);
}

console.log("store-shelf-v1: ok");
