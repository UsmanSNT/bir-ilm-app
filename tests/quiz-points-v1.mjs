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
const { saveResults, markSessionStarted, openGame, flushActiveGames, resetGames } = await load("server/services/quiz-game.ts");
const { quizActivityOf } = await load("server/services/library.ts");
const { quizLeaderboard } = await load("server/services/quiz-leaderboard.ts");
const { quizResultsHistory } = await load("server/services/quizzes.ts");
const db = createDb(env.DB);

// Oldingi (tugallanmagan) bajarilishdan qolgan test qatorlarini olib tashlaymiz: test har doim toza holatdan boshlanadi.
const purgeTestRows = () => {
  sqlite.exec("DELETE FROM quiz_results WHERE quiz_id LIKE 'pts-%' OR user_id LIKE 'pts-%' OR session_id LIKE 'pts-%'");
  sqlite.exec("DELETE FROM user_activity WHERE user_id LIKE 'pts-%'");
  sqlite.exec("DELETE FROM quiz_sessions WHERE id LIKE 'pts-%'");
  sqlite.exec("DELETE FROM quizzes WHERE id LIKE 'pts-%'");
  sqlite.exec("DELETE FROM users WHERE id LIKE 'pts-%'");
};
purgeTestRows();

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

// 6) Qayta o'tkazish: yangi natijalar alohida saqlanadi, reytingni o'zgartirmaydi, tarixda qoladi.
await markSessionStarted(db, "pts-s");
await markSessionStarted(db, "pts-s");
await saveResults(db, quizId, "pts-s", [
  { userId: "pts-a", score: 100, correct: 1, rank: 1 },
  { userId: "pts-b", score: 50, correct: 1, rank: 2 },
], 3, []);
const runTwo = sqlite.prepare("SELECT user_id AS userId, score, bonus FROM quiz_results WHERE session_id = 'pts-s' AND run = 2 ORDER BY user_id").all();
assert.equal(runTwo.length, 2, "ikkinchi o'tkazish natijalari alohida yoziladi");
const after = await quizLeaderboard(db, "pts-a", "all", "team");
assert.equal(after.rows.find((r) => r.userId === "pts-a").score, 3500, "reyting birinchi natijada qoladi (qayta o'tkazish ta'sir qilmaydi)");
assert.equal(await quizActivityOf(db, "pts-a"), quizActivityPoints(3500), "faollik ham birinchi natijada qoladi");
const history = await quizResultsHistory(db, quizId);
const runsOfSession = history.sessions.filter((x) => x.sessionId === "pts-s").map((x) => x.run).sort();
assert.deepEqual(runsOfSession, [1, 2], "tarixda ikkala o'tkazish ham bor");
console.log("PASS: qayta o'tkazish — yangi natija saqlanadi, reyting va faollik o'zgarmaydi, tarixda ikkala o'tkazish.");

// 7) Server to'xtaganda boshlangan o'yin natijasi saqlanadi (flushActiveGames).
const flushQuiz = "pts-flush-q";
sqlite.prepare("INSERT OR IGNORE INTO quizzes (id, title, time_seconds, play_mode, created_by) VALUES (?, 'Flush', 20, 'group', 'pts-host')").run(flushQuiz);
sqlite.prepare("INSERT OR IGNORE INTO quiz_questions (id, quiz_id, position, prompt, choices, answer) VALUES ('pts-fq1', ?, 0, 'Savol?', '[\"A\",\"B\"]', 0)").run(flushQuiz);
for (const [id, name] of [["pts-fa", "Ali F"], ["pts-fb", "Bobur F"], ["pts-ga", "Gulnora G"], ["pts-gb", "Gani G"]]) {
  sqlite.prepare("INSERT OR IGNORE INTO users (id, name) VALUES (?, ?)").run(id, name);
}
sqlite.prepare("INSERT OR IGNORE INTO quiz_sessions (id, quiz_id, starts_at, code, created_by) VALUES ('pts-fs', ?, ?, '444444', 'pts-host')").run(flushQuiz, new Date().toISOString());
const hooks = { onPhase() {}, onRoster() {}, onProgress() {} };
const frozen = { t: 1_000_000 };
const frozenClock = { now: () => frozen.t, setTimeout: () => 0, clearTimeout: () => {} };
const flushGame = await openGame(db, "pts-fs", hooks, frozenClock);
flushGame.join("pts-host", "Boshlovchi", true);
flushGame.join("pts-fa", "Ali F", false);
flushGame.join("pts-fb", "Bobur F", false);
await markSessionStarted(db, "pts-fs");
flushGame.start(true, { title: "Flush", questions: [{ prompt: "Savol?", choices: ["A", "B"], answer: 0 }], timeSeconds: 20 });
flushGame.answer("pts-fa", 0, 0);
assert.equal(flushGame.phase, "question", "Bobur javob bermagan: savol hali ochiq");
await flushActiveGames();
const flushed = sqlite.prepare("SELECT user_id AS userId, score FROM quiz_results WHERE session_id = 'pts-fs' ORDER BY user_id").all();
assert.equal(flushed.length, 2, "server to'xtaganda ham barcha ishtirokchilar natijasi saqlanadi");
assert.ok(flushed.find((r) => r.userId === "pts-fa").score > 0);
assert.notEqual(sqlite.prepare("SELECT finished_at FROM quiz_sessions WHERE id = 'pts-fs'").get().finished_at, null, "yakunlangan deb belgilanadi");
console.log("PASS: server to'xtaganda boshlangan o'yin natijasi bazaga yoziladi.");

// 8) Tashlab ketilgan (uzoq harakatsiz) o'yin yo'qolmaydi: keyingi xona ochilganda yakunlanadi va natija saqlanadi.
resetGames();
sqlite.prepare("INSERT OR IGNORE INTO quiz_sessions (id, quiz_id, starts_at, code, created_by) VALUES ('pts-ss', ?, ?, '555555', 'pts-host')").run(flushQuiz, new Date().toISOString());
sqlite.prepare("INSERT OR IGNORE INTO users (id, name) VALUES ('pts-ia', 'Ilhom I')").run();
sqlite.prepare("INSERT OR IGNORE INTO users (id, name) VALUES ('pts-ib', 'Iroda I')").run();
const idleGame = await openGame(db, "pts-ss", hooks, frozenClock);
idleGame.join("pts-host", "Boshlovchi", true);
idleGame.join("pts-ia", "Ilhom I", false);
idleGame.join("pts-ib", "Iroda I", false);
await markSessionStarted(db, "pts-ss");
idleGame.start(true, { title: "Idle", questions: [{ prompt: "Savol?", choices: ["A", "B"], answer: 0 }], timeSeconds: 20 });
idleGame.answer("pts-ia", 0, 0);
assert.equal(idleGame.phase, "question");
// Boshqa xona ochilganda tashlab ketilgan o'yin 3 soatdan keyin (haqiqiy soat bo'yicha) yakunlanadi.
await openGame(db, "pts-fs", hooks);
const idleRows = sqlite.prepare("SELECT user_id AS userId, score FROM quiz_results WHERE session_id = 'pts-ss' ORDER BY user_id").all();
assert.equal(idleRows.length, 2, "tashlab ketilgan o'yin natijasi yo'qolmaydi (ikkala ishtirokchi ham)");
assert.ok(idleRows.find((r) => r.userId === "pts-ia").score > 0, "javob bergan ishtirokchining balli saqlanadi");
console.log("PASS: tashlab ketilgan o'yin yo'qolmaydi — natijasi yakunlanib saqlanadi.");
resetGames();

// 9) Yakka yechish (xizmat darajasi). Jamoaviy-birinchi viktorina: jamoaviy o'yin tugamaguncha yakka yopiq; yakka natija
//    bonussiz yoziladi; jamoaviy natija xizmat orqali yozilmaydi. Eski «jamoaviy va yakka» viktorina o'z qoidasi bilan.
const { recordResult } = await load("server/services/quizzes.ts");
sqlite.prepare("INSERT OR IGNORE INTO quizzes (id, title, time_seconds, play_mode, created_by, is_public) VALUES ('pts-win-q', 'Yakka', 20, 'group', 'pts-host', 1)").run();
sqlite.prepare("INSERT OR IGNORE INTO quiz_sessions (id, quiz_id, starts_at, code, created_by) VALUES ('pts-win-s', 'pts-win-q', ?, '666666', 'pts-host')").run(new Date().toISOString());
for (const [id, name] of [["pts-w1", "W1"], ["pts-w2", "W2"], ["pts-w3", "W3"], ["pts-w4", "W4"], ["pts-w5", "W5"]]) {
  sqlite.prepare("INSERT OR IGNORE INTO users (id, name) VALUES (?, ?)").run(id, name);
}
const submit = (userId, correct, score) => recordResult(db, userId, { quizId: "pts-win-q", sessionId: null, correct, total: 3, score });
await assert.rejects(() => submit("pts-w1", 3, 3000), /Yakka yechish hozir ochiq emas/, "jamoaviy o'yin tugamaguncha yakka yopiq");
await assert.rejects(
  () => recordResult(db, "pts-w1", { quizId: "pts-win-q", sessionId: "pts-win-s", correct: 3, total: 3, score: 3000 }),
  /Jamoaviy natija faqat jonli xonada saqlanadi/,
  "jamoaviy natija xizmat orqali yozilmaydi",
);
console.log("PASS: jamoaviy o'yin tugamaguncha yakka yopiq; sessionId bilan natija rad etiladi.");

// Jamoaviy o'yin tugadi (natijalar saqlangan): yakka ochiladi.
const finishedAt = new Date().toISOString();
sqlite.prepare("UPDATE quiz_sessions SET started_at = ?, finished_at = ? WHERE id = 'pts-win-s'").run(finishedAt, finishedAt);
assert.equal((await submit("pts-w1", 3, 3000)).score, 3000);
await submit("pts-w2", 2, 2000);
await submit("pts-w3", 1, 1000);
await submit("pts-w4", 1, 600);
assert.equal((await submit("pts-w1", 1, 100)).score, 500, "eng kami ballga ko'tariladi; takroriy urinish ham alohida yoziladi");
const soloRows = sqlite.prepare("SELECT user_id AS userId, score, bonus, session_id AS sessionId FROM quiz_results WHERE quiz_id = 'pts-win-q' ORDER BY user_id").all();
assert.equal(soloRows.length, 5, "har bir yakka urinish alohida yoziladi");
assert.ok(soloRows.every((r) => r.bonus === 0 && r.sessionId === null), "yakka natijada bonus va sessiya yo'q");
const soloHistory = await quizResultsHistory(db, "pts-win-q");
assert.deepEqual(soloHistory.sessions, [], "yakka natija jamoaviy o'tkazishga aralashmaydi");
assert.equal(soloHistory.solo.find((r) => r.userId === "pts-w1").score, 3000, "tarixda birinchi urinish qoladi");

// Xona yopilishi yakka yechishni o'chirmaydi: yakka ochiqlik faqat jamoaviy o'yin tugaganiga bog'liq.
sqlite.prepare("UPDATE quiz_sessions SET ended_at = ? WHERE id = 'pts-win-s'").run(new Date().toISOString());
assert.equal((await submit("pts-w5", 1, 500)).score, 500, "xona yopilgach ham yakka yechish ochiq");

// Ommaga yopiq viktorinada yakka yechish yopiq.
sqlite.prepare("UPDATE quizzes SET is_public = 0 WHERE id = 'pts-win-q'").run();
await assert.rejects(() => submit("pts-w5", 1, 500), /Yakka yechish hozir ochiq emas/, "ommaga yopiq viktorinada yakka yopiq");
sqlite.prepare("UPDATE quizzes SET is_public = 1 WHERE id = 'pts-win-q'").run();

// Eski «jamoaviy va yakka» viktorina (team_required = 0): jamoaviy o'yin talab qilinmaydi, yakka ochiq.
sqlite.prepare("INSERT OR IGNORE INTO quizzes (id, title, time_seconds, play_mode, created_by, is_public, team_required) VALUES ('pts-leg-q', 'Eski', 20, 'group_solo', 'pts-host', 1, 0)").run();
assert.equal((await recordResult(db, "pts-w1", { quizId: "pts-leg-q", sessionId: null, correct: 2, total: 3, score: 1500 })).score, 1500, "eski viktorina o'z qoidasi bilan yakka ochiq");
console.log("PASS: yakka yechish: jamoaviy-birinchi viktorinada jamoaviy o'yin tugagach ochiladi; bonussiz; eski viktorina o'z qoidasi bilan.");

// Tozalash: test qatorlari boshqa testlarga ta'sir qilmasin.
purgeTestRows();
console.log("HAMMASI O'TDI: viktorina ballari.");
