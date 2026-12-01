/**
 * Kitob muqovasi ranglari: har qanday #RRGGBB rang uchun matn o'qiladigan bo'lishi kerak.
 * Ishga tushirish: `node --experimental-strip-types tests/book-cover-v1.mjs`
 */
import assert from "node:assert/strict";
import { coverTones, contrastRatio, parseHexColor } from "../lib/book-cover.ts";

const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

assert.deepEqual(parseHexColor("#1E2F6E"), [0x1e, 0x2f, 0x6e]);
assert.equal(parseHexColor("navy"), null);
assert.equal(parseHexColor("#12345"), null);

// Har bir rang: nom joylashgan pastki qism ustida matn kontrasti ≥ 4.5:1.
let checked = 0;
for (let r = 0; r < 256; r += 17) {
  for (let g = 0; g < 256; g += 17) {
    for (let b = 0; b < 256; b += 17) {
      const tones = coverTones(hex([r, g, b]));
      const bottom = parseHexColor(tones.bottom);
      const ink = parseHexColor(tones.ink);
      assert.ok(bottom && ink, `noto'g'ri rang: ${JSON.stringify(tones)}`);
      assert.ok(contrastRatio(ink, bottom) >= 4.5, `kontrast yetmaydi: ${hex([r, g, b])} → ${JSON.stringify(tones)}`);
      checked++;
    }
  }
}

// Ishlatilgan kitob ranglari va yaroqsiz qiymat (zaxira rang).
assert.equal(coverTones("#f6e7c6").ink, "#1b1a2e", "och rangda matn to'q bo'lishi kerak");
assert.notEqual(coverTones("#1e2f6e").top, coverTones("#1e2f6e").bottom, "gradient bo'lishi kerak");
assert.deepEqual(coverTones("bad"), coverTones("#1e2f6e"), "noto'g'ri rang zaxira rangga tushadi");

console.log(`book-cover-v1: ${checked} ta rang tekshirildi — ok`);
