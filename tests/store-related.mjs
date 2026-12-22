/** O'xshash kitoblar va tartib: `node --experimental-strip-types tests/store-related.mjs` */
import assert from "node:assert/strict";
import { availableFirst, relatedBooks } from "../lib/store-related.ts";

const book = (id, extra = {}) => ({ id, author: "", category: "", tags: [], shopId: "main", stock: null, reviews: 0, rating: 0, ...extra });

const list = [book("a", { stock: 0 }), book("b"), book("c", { stock: 0 }), book("d", { stock: 2 })];
assert.deepEqual(availableFirst(list).map((b) => b.id), ["b", "d", "a", "c"]);
assert.equal(list[0].id, "a", "kirish massivi o'zgarmaydi");

const current = book("x", { author: "Ibn Xaldun", category: "Tarix, jamyat", tags: ["ilm"] });
const all = [
  current,
  book("tarix", { category: "Tarix" }),
  book("muallif", { author: "Ibn Xaldun", category: "Tarix, jamyat" }),
  book("teg", { tags: ["ilm"] }),
  book("tugagan", { author: "Ibn Xaldun", category: "Tarix, jamyat", stock: 0 }),
  book("begona", { category: "Psixologiya", reviews: 9 }),
  book("janrsiz"),
];
const { similar, others } = relatedBooks(current, all);
assert.deepEqual(similar.map((b) => b.id), ["muallif", "tarix", "teg", "tugagan"]);
assert.deepEqual(others.map((b) => b.id), ["begona", "janrsiz"], "janrsiz kitob o'xshash hisoblanmaydi");
assert.equal(relatedBooks(book("y"), [book("y")]).similar.length, 0);
console.log("PASS: o'xshash kitoblar va tugaganlar tartibi.");
