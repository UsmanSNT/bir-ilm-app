/**
 * Vaqt yordamchilari: serverdagi SQLite vaqti UTC deb o'qiladi; ko'rinish — «Hozirgina», «N daqiqa oldin», «N soat oldin», «13-okt».
 * Ishga tushirish: `node --experimental-strip-types tests/format-time-v1.mjs`
 */
import assert from "node:assert/strict";
import { parseServerTime, relativeTimeUz } from "../lib/format-time.ts";

// SQLite CURRENT_TIMESTAMP ("YYYY-MM-DD HH:MM:SS") UTC sifatida o'qiladi, ISO bilan ham ishlaydi.
assert.equal(parseServerTime("2026-11-30 12:00:00"), Date.UTC(2026, 10, 30, 12));
assert.equal(parseServerTime("2026-11-30T12:00:00Z"), Date.UTC(2026, 10, 30, 12));
assert.equal(parseServerTime("2026-11-30T17:00:00+05:00"), Date.UTC(2026, 10, 30, 12));
assert.ok(Number.isNaN(parseServerTime("yaroqsiz")));

const now = Date.UTC(2026, 10, 30, 12, 0, 0);
const at = (ms) => new Date(now - ms).toISOString().replace("T", " ").slice(0, 19);
assert.equal(relativeTimeUz(at(0), now), "Hozirgina");
assert.equal(relativeTimeUz(at(60_000), now), "Hozirgina");
assert.equal(relativeTimeUz(at(5 * 60_000), now), "5 daqiqa oldin");
assert.equal(relativeTimeUz(at(3 * 3600_000), now), "3 soat oldin");
assert.match(relativeTimeUz(at(3 * 86400_000), now), /^\d{1,2}-(yan|fev|mar|apr|may|iyun|iyul|avg|sent|okt|noy|dek)$/);
assert.equal(relativeTimeUz("yaroqsiz", now), "");
console.log("format-time-v1: ok");
