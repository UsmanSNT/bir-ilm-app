/**
 * Viktorina ballari: jamoaviy o'rin bonusi, natijaning bir marta yozilishi, faollikka ulanish, reyting va engine o'rinlari.
 * Ishga tushirish: `node tests/quiz-points-v1.mjs`
 */
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const projectRoot = new URL("../", import.meta.url);
const d1Module = new URL("scripts/local-d1.mjs", projectRoot).href;

function isFile(url) {
  try {
    return statSync(fileURLToPath(url)).isFile();
  } catch {
    return false;
  }
}

function withExtension(url) {
  if (isFile(url)) return url;
  for (const candidate of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const attempt = `${url}${candidate}`;
    if (isFile(attempt)) return attempt;
  }
  return url;
}

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers") return { url: d1Module, shortCircuit: true };
    if (specifier.startsWith("@/")) return next(withExtension(new URL(specifier.slice(2), projectRoot).href), context);
    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) return next(withExtension(new URL(specifier, context.parentURL).href), context);
    return next(specifier, context);
  },
});

const { sqlite, env } = await import(d1Module);
const load = (path) => import(new URL(path, projectRoot).href);
const { createDb } = await load("server/db/client.ts");
const { placeBonus, quizActivityPoints, QUIZ_PLACE_BONUS } = await load("shared/contract/quiz.ts");
const { QuizGame } = await load("server/services/quiz-game-engine.ts");
const { saveResults } = await load("server/services/quiz-game.ts");
const { quizActivityOf } = await load("server/services/library.ts");
const { quizLeaderboard } = await load("server/services/quiz-leaderboard.ts");
const db = createDb(env.DB);

// 1) Sof qoidalar.
assert.equal(placeBonus(1), QUIZ_PLACE_BONUS[1]);
assert.equal(placeBonus(2), QUIZ_PLACE_BONUS[2]);
assert.equal(placeBonus(3), QUIZ_PLACE_BONUS[3]);
assert.equal(placeBonus(4), 0, "4-o'rin bonus olmaydi");
assert.equal(placeBonus(0), 0);
assert.equal(quizActivityPoints(1234), 123, "faollikka: 10 viktorina balli = 1 ball");
assert.equal(quizActivityPoints(-5), 0);
console.log("PASS: o'rin bonuslari va faollik ulushi qoidalari.");

// 2) Engine: o'rinlar tezlik va ball bo'yicha; ball 0 bo'lsa o'rin bonusi yo'q.
let now = 1_000_000;
const timers = [];
const clock = { now: () => now, setTimeout: (fn, ms) => { timers.push({ fn, at: now + ms }); return timers.length; }, clearTimeout: () => {} };
const captured = [];
const game = new QuizGame(
  { sessionId: "eng-s", quizId: "eng-q", title: "T", code: "111111", total: 1 },
  { onPhase() {}, onRoster() {}, onProgress() {}, onResults: (results, total) => captured.push({ results, total }) },
  clock,
);
game.join("host", "Boshlovchi", true);
for (const [id, name] of [["a", "Ali"], ["b", "Bobur"], ["c", "Dilnoza"]]) game.join(id, name, false);
game.start(true, { title: "T", questions: [{ prompt: "?", choices: ["x", "y"], answer: 0 }], timeSeconds: 20 });
now += 1000; game.answer("a", 0, 0);
now += 4000; game.answer("b", 0, 0);
now += 1000; game.answer("c", 0, 1);
assert.equal(captured.length, 1, "oxirgi savoldan keyin natija bir marta yuboriladi");
const byUser = Object.fromEntries(captured[0].results.map((r) => [r.userId, r]));
assert.deepEqual([byUser.a.rank, byUser.b.rank, byUser.c.rank], [1, 2, 3], "tezroq va ko'proq ball — yuqori o'rin");
assert.equal(byUser.c.score, 0, "noto'g'ri javob — 0 ball");
console.log("PASS: engine natijalarida o'rin (rank) bor, tartib ball va tezlik bo'yicha.");

// 3) Jamoaviy natijalar: bir marta yoziladi, bonus o'rin bo'yicha, 0 ballga bonus yo'q, faollik yangilanadi.
const quizId = "pts-team-q";
sqlite.prepare("INSERT OR IGNORE INTO users (id, name) VALUES (?, ?)").run("pts-host", "Boshlovchi");
for (const [id, name] of [["pts-a", "Ali P"], ["pts-b", "Bobur P"], ["pts-c", "Dilnoza P"], ["pts-z", "Zokir P"]]) {
  sqlite.prepare("INSERT OR IGNORE INTO users (id, name) VALUES (?, ?)").run(id, name);
}
sqlite.prepare("INSERT OR IGNORE INTO quizzes (id, title, time_seconds, play_mode, created_by) VALUES (?, 'Jamoaviy test', 20, 'group', 'pts-host')").run(quizId);
sqlite.prepare("INSERT OR IGNORE INTO quiz_sessions (id, quiz_id, starts_at, code, created_by) VALUES ('pts-s', ?, '2026-12-05T13:00:00Z', '222222', 'pts-host')").run(quizId);

const teamResults = [
  { userId: "pts-a", score: 2500, correct: 3, rank: 1 },
  { userId: "pts-b", score: 2400, correct: 3, rank: 2 },
  { userId: "pts-c", score: 1500, correct: 2, rank: 3 },
  { userId: "pts-z", score: 0, correct: 0, rank: 4 },
];
await saveResults(db, quizId, "pts-s", teamResults, 3, []);
const stored = sqlite.prepare("SELECT user_id AS userId, score, bonus FROM quiz_results WHERE session_id = 'pts-s' ORDER BY user_id").all();
const bonusOf = Object.fromEntries(stored.map((r) => [r.userId, r.bonus]));
assert.deepEqual(bonusOf, { "pts-a": 1000, "pts-b": 600, "pts-c": 300, "pts-z": 0 }, "bonus: 1/2/3-o'rin; 0 ball bo'lsa yo'q");

await saveResults(db, quizId, "pts-s", [{ userId: "pts-a", score: 9999, correct: 3, rank: 1 }], 3, []);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM quiz_results WHERE session_id = 'pts-s'").get().n, 4, "sessiya natijasi ikki marta yozilmaydi");
console.log("PASS: jamoaviy natija bir marta yoziladi; 1–3-o'rin bonusi beriladi; 0 ball bonus olmaydi.");

const aRow = sqlite.prepare("SELECT streak FROM user_activity WHERE user_id = 'pts-a'").get();
assert.ok(aRow, "natijadan keyin faollik qatori yaratilishi kerak");
const quizAct = await quizActivityOf(db, "pts-a");
assert.equal(quizAct, quizActivityPoints(2500 + 1000), "faollikka viktorina ulushi qo'shiladi");
assert.equal(sqlite.prepare("SELECT score FROM user_activity WHERE user_id = 'pts-a'").get().score, aRow.streak * 25 + quizAct, "faollik balli serverda qayta hisoblangan");
console.log("PASS: natijadan keyin foydalanuvchi faollik balli viktorina ulushi bilan yangilanadi.");

// 4) Reyting: jamoaviy rejimda ball = o'yin bali + bonus; yakkaniki alohida.
const board = await quizLeaderboard(db, "pts-a", "all", "team");
const aTeam = board.rows.find((r) => r.userId === "pts-a");
assert.equal(aTeam.score, 3500, "jamoaviy reyting: o'yin bali + 1-o'rin bonusi");
const soloBoard = await quizLeaderboard(db, "pts-a", "all", "solo");
assert.ok(!soloBoard.rows.some((r) => r.userId === "pts-a" && r.score === 3500), "yakka reytingga jamoaviy natija aralashmaydi");
console.log("PASS: reyting jamoaviy va yakka alohida; jamoaviyda bonus hisobga olinadi.");

// 5) Takroriy jamoaviy qatorlarni bazaning o'zi rad etadi (unique indeks).
assert.throws(
  () => sqlite.prepare("INSERT INTO quiz_results (id, quiz_id, session_id, user_id, correct, total, score) VALUES ('pts-dup', ?, 'pts-s', 'pts-a', 1, 3, 1)").run(quizId),
  /UNIQUE/,
  "bir sessiyada bir foydalanuvchi ikki marta jamoaviy natija yoza olmaydi",
);
console.log("PASS: baza darajasida bir sessiya — bir natija.");

// Tozalash: test qatorlari boshqa testlarga ta'sir qilmasin.
sqlite.exec("DELETE FROM quiz_results WHERE quiz_id = 'pts-team-q' OR user_id LIKE 'pts-%'");
sqlite.exec("DELETE FROM user_activity WHERE user_id LIKE 'pts-%'");
sqlite.exec("DELETE FROM quiz_sessions WHERE id = 'pts-s'");
sqlite.exec("DELETE FROM quizzes WHERE id = 'pts-team-q'");
sqlite.exec("DELETE FROM users WHERE id LIKE 'pts-%'");
console.log("HAMMASI O'TDI: viktorina ballari.");
