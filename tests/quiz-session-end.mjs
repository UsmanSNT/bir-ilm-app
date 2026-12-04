/**
 * Jamoaviy xona holati va yakka yechish qoidasi (vaqtsiz modeli).
 * Ishga tushirish: `node --experimental-strip-types tests/quiz-session-end.mjs`
 */
import assert from "node:assert/strict";
import { quizSessionState, quizSoloOpen } from "../shared/contract/quiz.ts";

const T = "2026-11-27T10:00:00.000Z";

// Yangi xona: boshlovchi hali o'yinni boshlamagan — kutish holatida.
assert.equal(quizSessionState({ startedAt: null, endedAt: null, finishedAt: null }), "lobby");

// Boshlovchi o'yinni boshlagan — jonli.
assert.equal(quizSessionState({ startedAt: T, endedAt: null, finishedAt: null }), "live");

// O'yin tugadi (natijalar saqlandi), lekin moderator xonani yopmagan: xona yana kutish holatida —
// keyingi o'yinni boshlash mumkin. Faqat moderator yopishi xonani yopadi.
assert.equal(quizSessionState({ startedAt: T, endedAt: null, finishedAt: T }), "lobby", "tugagan o'yin xonani yopmaydi");

// Moderator yopgan xona — har qanday holatda yopiq, hatto o'yin ketayotgan bo'lsa ham.
assert.equal(quizSessionState({ startedAt: null, endedAt: T, finishedAt: null }), "ended", "kutish xonasi yopilsa");
assert.equal(quizSessionState({ startedAt: T, endedAt: T, finishedAt: null }), "ended", "jonli xona yopilsa");
assert.equal(quizSessionState({ startedAt: T, endedAt: T, finishedAt: T }), "ended", "tugagan va yopilgan xona");

// Vaqt bilan yopilmaydi: hech qanday ochilish/yopilish vaqti yo'q, faqat endedAt.
assert.equal(quizSessionState({}), "lobby", "maydonlar yo'q bo'lsa kutish");

// Yangi (jamoaviy-birinchi) viktorina: jamoaviy o'yin tugamaguncha yakka yechish yopiq.
assert.equal(quizSoloOpen({ teamRequired: true, legacySoloOpen: false, teamDone: false }), false, "jamoaviy o'yin yo'q");
assert.equal(quizSoloOpen({ teamRequired: true, legacySoloOpen: true, teamDone: false }), false, "eski qoida yangi viktorinaga ta'sir qilmaydi");
assert.equal(quizSoloOpen({ teamRequired: true, legacySoloOpen: false, teamDone: true }), true, "jamoaviy o'yin tugagach ochiladi");

// Eski viktorina (team_required = 0): o'zining eski qoidasi.
assert.equal(quizSoloOpen({ teamRequired: false, legacySoloOpen: true, teamDone: false }), true, "eski «jamoaviy va yakka» qoidasi");
assert.equal(quizSoloOpen({ teamRequired: false, legacySoloOpen: false, teamDone: true }), false, "eski viktorinada jamoaviy o'yin yakkani ochmaydi");

console.log("PASS: xona holati (kutish / jonli / yopilgan) faqat moderator harakatlaridan kelib chiqadi.");
console.log("PASS: yakka yechish qoidasi: yangi viktorina jamoaviydan keyin, eski viktorina o'z qoidasi bilan.");
console.log("\nHAMMASI O'TDI: jamoaviy xona holati va yakka yechish qoidasi.");
