/**
 * Gurung lentasini ommabop saralash testlari.
 * Ishga tushirish: `node --experimental-strip-types tests/feed-rank.mjs`
 */
import assert from "node:assert/strict";
import { hotScore, parseOffset, rankHot, HOT_POOL } from "../server/services/feed-rank.ts";

const now = Date.parse("2026-11-30T12:00:00Z");
const at = (hoursAgo) => new Date(now - hoursAgo * 3_600_000).toISOString().replace("T", " ").slice(0, 19);
const post = (id, hoursAgo, likes = 0, comments = 0, views = 0) => ({ id, createdAt: at(hoursAgo), likes, comments, views });

// 1. Faollik teng bo'lsa — yangisi yuqorida.
assert.deepEqual(rankHot([post("old", 10), post("new", 1)], now).map((p) => p.id), ["new", "old"]);
console.log("PASS: faollik teng bo'lsa yangi post yuqorida.");

// 2. Bir xil yoshda — ko'proq izoh/yurakcha olgan yuqorida; izoh yurakchadan qimmatroq.
assert.deepEqual(rankHot([post("likes2", 3, 2), post("comment2", 3, 0, 2), post("quiet", 3)], now).map((p) => p.id), ["comment2", "likes2", "quiet"]);
console.log("PASS: izoh yurakchadan og'irroq, sokin post pastda.");

// 3. Ko'p ko'rilgan va muhokama qilingan kechagi post yangi sokin postdan yuqoriga chiqadi.
assert.equal(rankHot([post("fresh-quiet", 0.5), post("yesterday-hot", 20, 30, 12, 400)], now)[0].id, "yesterday-hot");
console.log("PASS: kechagi ommabop post yangi sokin postdan yuqorida.");

// 3b. Kun davomida muhokama qilingan post yangi, hech kim ko'rmagan postdan yuqorida (foydalanuvchi talabi).
assert.deepEqual(
  rankHot([post("new-quiet", 0.5), post("mid", 3, 2), post("day-discussed", 20, 4, 5, 60)], now).map((p) => p.id),
  ["day-discussed", "mid", "new-quiet"],
);
console.log("PASS: ko'p ko'rilgan va izohlangan post yangi sokin postdan yuqorida.");

// 4. Juda eski mashhur post vaqt o'tishi bilan pastga tushadi.
assert.equal(rankHot([post("ancient-hot", 24 * 60, 50, 20, 900), post("today-some", 2, 3, 1, 20)], now)[0].id, "today-some");
console.log("PASS: eski mashhur post vaqt bilan pastga tushadi.");

// 5. Asl massiv o'zgarmaydi; noto'g'ri sana yiqitmaydi.
const input = [post("a", 1), post("b", 2)];
rankHot(input, now);
assert.deepEqual(input.map((p) => p.id), ["a", "b"]);
assert.ok(Number.isFinite(hotScore({ id: "x", createdAt: "noto'g'ri", likes: 1, comments: 0, views: 0 }, now)));
console.log("PASS: asl massiv o'zgarmaydi, buzuq sana yiqitmaydi.");

// 6. offset: manfiy, matn va juda katta qiymatlar chegaralanadi.
assert.equal(parseOffset(null), 0);
assert.equal(parseOffset("-5"), 0);
assert.equal(parseOffset("abc"), 0);
assert.equal(parseOffset("40"), 40);
assert.equal(parseOffset("999999"), HOT_POOL);
console.log("PASS: offset xavfsiz chegaralanadi.");

console.log("\nHAMMASI O'TDI: lenta saralash.");
