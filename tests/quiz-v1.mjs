/**
 * Viktorinalar testlari (API darajasi): ommaga ochish, jamoaviy-birinchi xona, yakka yechish, natijalar.
 * Ishga tushirish: `node tests/quiz-v1.mjs`
 */
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const projectRoot = new URL("../", import.meta.url);
const d1Module = new URL("scripts/local-d1.mjs", projectRoot).href;

/** Bundler kengaytmasiz import qiladi; Node uchun uni o'zimiz topamiz. */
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

// Loyihada `@/*` aliasi va Worker moduli ishlatiladi; Node uchun ularni
// preview serveri qiladigan tarzda xaritalaymiz.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers") return { url: d1Module, shortCircuit: true };

    if (specifier.startsWith("@/")) {
      return next(withExtension(new URL(specifier.slice(2), projectRoot).href), context);
    }

    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      return next(withExtension(new URL(specifier, context.parentURL).href), context);
    }

    return next(specifier, context);
  },
});

const { sqlite } = await import(d1Module);

const load = (path) => import(new URL(path, projectRoot).href);
const session = await load("app/api/v1/auth/session/route.ts");
const register = await load("app/api/v1/auth/register/route.ts");
const quizzes = await load("app/api/v1/quizzes/route.ts");
const quiz = await load("app/api/v1/quizzes/[id]/route.ts");
const sessionsRoute = await load("app/api/v1/quizzes/[id]/sessions/route.ts");
const sessionRoute = await load("app/api/v1/quizzes/[id]/sessions/[sid]/route.ts");
const endRoute = await load("app/api/v1/quizzes/[id]/sessions/[sid]/end/route.ts");
const publishRoute = await load("app/api/v1/quizzes/[id]/publish/route.ts");
const historyRoute = await load("app/api/v1/quizzes/[id]/results/route.ts");
const joinRoute = await load("app/api/v1/quizzes/join/route.ts");
const resultsRoute = await load("app/api/v1/quizzes/results/route.ts");

const ORIGIN = "http://127.0.0.1:8787";
const created = new Set();
let ipCounter = 0;

async function call(handler, path, { expect = 200, method = "GET", body, cookie, ip, params } = {}) {
  const response = await handler(new Request(`${ORIGIN}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      Origin: ORIGIN,
      "X-Forwarded-For": ip ?? `10.0.0.${++ipCounter % 250}`,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), { params: Promise.resolve(params ?? {}) });
  const payload = await response.json();
  assert.equal(response.status, expect, `${method} ${path} → ${response.status}: ${JSON.stringify(payload)}`);
  const setCookie = response.headers.get("set-cookie");
  return { payload, cookie: setCookie ? setCookie.split(";")[0] : null };
}

async function guest() {
  const { payload, cookie } = await call(session.POST, "/api/v1/auth/session", { method: "POST", body: { platform: "web" }, expect: 201 });
  created.add(payload.data.userId);
  return { userId: payload.data.userId, cookie };
}
const suffix = Math.random().toString(36).slice(2, 8);
const makeUser = async (label, role) => {
  const g = await guest();
  const reg = await call(register.POST, "/api/v1/auth/register", { method: "POST", cookie: g.cookie, expect: 201, body: { name: `Viktorina ${label}`, email: `quiz-${label}-${suffix}@example.com`, password: "kitob-sevaman-1" } });
  if (role) sqlite.prepare("UPDATE users SET role=? WHERE id=?").run(role, reg.payload.data.userId);
  return { cookie: reg.cookie, userId: reg.payload.data.userId };
};
const q = (prompt, choices, answer) => ({ prompt, choices, answer });
const valid = { title: "Atom odatlar", bookId: null, questions: [q("Muallif kim?", ["James Clear", "Cal Newport"], 0), q("Odat halqasi necha bosqich?", ["2", "3", "4"], 2)] };

const listOf = async (cookie) => (await call(quizzes.GET, "/api/v1/quizzes", { cookie })).payload.data.items;
const itemOf = (items, id) => items.find((x) => x.id === id);
const errorOf = (result) => result.payload.error?.message;

try {
  const admin = await makeUser("admin", "admin");
  const user = await makeUser("user");
  const moderator = await makeUser("mod", "moderator");
  const g0 = await guest();

  // Ruxsatlar: yaratish faqat admin/moderator.
  await call(quizzes.POST, "/api/v1/quizzes", { method: "POST", cookie: user.cookie, body: valid, expect: 403 });
  await call(quizzes.POST, "/api/v1/quizzes", { method: "POST", cookie: g0.cookie, body: valid, expect: 403 });

  // Tekshiruvlar
  const bad = (body) => call(quizzes.POST, "/api/v1/quizzes", { method: "POST", cookie: admin.cookie, body, expect: 422 });
  await bad({ ...valid, title: " " });
  await bad({ ...valid, questions: [] });
  await bad({ ...valid, questions: [q("S?", ["faqat bitta"], 0)] });
  await bad({ ...valid, questions: [q("S?", ["A", "B"], 2)] });
  await bad({ ...valid, questions: [q("S?", ["A", "a"], 0)] });
  await bad({ ...valid, questions: [q("", ["A", "B"], 0)] });
  await bad({ ...valid, timeSeconds: 7 });
  await call(quizzes.POST, "/api/v1/quizzes", { method: "POST", cookie: admin.cookie, body: { ...valid, bookId: "yoq-kitob" }, expect: 400 });
  console.log("PASS: Ruxsatlar va tekshiruvlar: faqat admin/moderator yaratadi; bo'sh nom, savolsiz, bitta variant, noto'g'ri javob, takror variant, vaqt ro'yxatda yo'q, yo'q kitob rad etiladi.");

  // Yaratish: yangi viktorina ommaga yopiq, jamoaviy-birinchi, ochilish vaqti yo'q.
  const made = (await call(quizzes.POST, "/api/v1/quizzes", { method: "POST", cookie: admin.cookie, body: valid, expect: 201 })).payload.data;
  assert.equal(made.questions.length, 2);
  assert.equal(made.minutes, 1);
  assert.equal(made.timeSeconds, 20, "Vaqt berilmasa — standart 20 soniya");
  assert.equal(made.isPublic, false, "Yangi viktorina ommaga yopiq");
  assert.equal(made.teamDone, false);
  assert.equal(made.soloOpen, false, "Jamoaviy o'yin tugamaguncha yakka yopiq");
  assert.equal(made.soloPossible, true);
  assert.deepEqual(made.sessions, []);

  // Ommaga yopiq: ro'yxatda faqat boshqaruvchiga ko'rinadi; havola orqali ham ochiq xona bo'lmaguncha 404.
  assert.equal(itemOf(await listOf(g0.cookie), made.id), undefined, "Oddiy foydalanuvchi ro'yxatida yo'q");
  assert.equal(itemOf(await listOf(user.cookie), made.id), undefined, "Oddiy foydalanuvchi ro'yxatida yo'q");
  assert.equal(itemOf(await listOf(moderator.cookie), made.id), undefined, "Boshqa moderatorning yopiq viktorinasi ko'rinmaydi");
  const adminSeen = itemOf(await listOf(admin.cookie), made.id);
  assert.equal(adminSeen.canManage, true);
  assert.equal(adminSeen.questions.length, 2, "Boshqaruvchi savollarni ko'radi");
  assert.deepEqual(adminSeen.questions[1], { prompt: "Odat halqasi necha bosqich?", choices: ["2", "3", "4"], answer: 2 });
  await call(quiz.GET, `/api/v1/quizzes/${made.id}`, { cookie: g0.cookie, params: { id: made.id }, expect: 404 });
  console.log("PASS: Yangi viktorina ommaga yopiq: ro'yxatda va havola orqali oddiy foydalanuvchiga ko'rinmaydi.");

  // Kitobga bog'lash va tahrirlash (savollar almashtiriladi, ommaga ochiqlik o'zgarmaydi).
  const bookId = `quiz-book-${suffix}`;
  sqlite.prepare("INSERT INTO books (id, title, author, summary, color, created_by) VALUES (?, 'Sinov kitobi', 'Muallif', '', '#123456', ?)").run(bookId, admin.userId);
  const linked = (await call(quiz.PUT, `/api/v1/quizzes/${made.id}`, { method: "PUT", cookie: admin.cookie, params: { id: made.id }, body: { ...valid, title: "Yangilangan", bookId, questions: [...valid.questions, q("Uchinchi?", ["a", "b", "c", "d"], 3)] } })).payload.data;
  assert.equal(linked.bookId, bookId);
  assert.equal(linked.title, "Yangilangan");
  assert.equal(linked.questions.length, 3);
  assert.equal(linked.questions[2].answer, 3);
  assert.equal(linked.isPublic, false, "Tahrirlash ommaga ochiqlikni o'zgartirmaydi");
  await call(quiz.PUT, `/api/v1/quizzes/${made.id}`, { method: "PUT", cookie: user.cookie, params: { id: made.id }, body: valid, expect: 403 });
  await call(quiz.PUT, `/api/v1/quizzes/${made.id}`, { method: "PUT", cookie: moderator.cookie, params: { id: made.id }, body: { ...valid, bookId }, expect: 403 });
  await call(quiz.PUT, "/api/v1/quizzes/qz_yoq", { method: "PUT", cookie: admin.cookie, params: { id: "qz_yoq" }, body: valid, expect: 404 });
  console.log("PASS: Tahrirlash (savollar almashtiriladi, ommaga ochiqlik saqlanadi), kitobga bog'lash, begona tahrirlash 403.");

  // Muqova rasmi: faqat quiz-media yuklagan `/media/quiz/` yo'li qabul qilinadi.
  await bad({ ...valid, image: "/etc/passwd" });
  await bad({ ...valid, image: "/media/quiz/../../secret.png" });
  const imageUrl = "/media/quiz/abcdefghijklmnop.png";
  const withImage = (await call(quizzes.POST, "/api/v1/quizzes", { method: "POST", cookie: admin.cookie, body: { ...valid, title: "Rasmli", image: imageUrl }, expect: 201 })).payload.data;
  assert.equal(withImage.image, imageUrl);
  const noImage = (await call(quiz.PUT, `/api/v1/quizzes/${withImage.id}`, { method: "PUT", cookie: admin.cookie, params: { id: withImage.id }, body: { ...valid, title: "Rasmli", image: null } })).payload.data;
  assert.equal(noImage.image, null, "Rasm olib tashlanganda maydon bo'shaydi");
  assert.equal(itemOf(await listOf(admin.cookie), made.id).image, null);
  console.log("PASS: Muqova rasmi: faqat /media/quiz/ yo'li qabul qilinadi, olib tashlash saqlanadi.");

  // Moderator faqat o'zi yaratgan viktorinani boshqaradi.
  const ownQuiz = (await call(quizzes.POST, "/api/v1/quizzes", { method: "POST", cookie: moderator.cookie, body: { ...valid, title: "Moderator viktorinasi" }, expect: 201 })).payload.data;
  const ownEdit = (await call(quiz.PUT, `/api/v1/quizzes/${ownQuiz.id}`, { method: "PUT", cookie: moderator.cookie, params: { id: ownQuiz.id }, body: { ...valid, title: "Moderator viktorinasi", bookId } })).payload.data;
  assert.equal(ownEdit.bookId, bookId, "O'z viktorinasini tahrirlaydi");
  const modList = await listOf(moderator.cookie);
  assert.equal(itemOf(modList, ownQuiz.id).canManage, true, "O'z viktorinasida canManage=true");
  assert.equal(itemOf(modList, made.id), undefined, "Boshqasining yopiq viktorinasi ro'yxatda yo'q");
  assert.ok((await listOf(admin.cookie)).every((x) => x.canManage === true), "Admin hammasini boshqaradi");
  await call(sessionsRoute.POST, `/api/v1/quizzes/${made.id}/sessions`, { method: "POST", cookie: moderator.cookie, params: { id: made.id }, expect: 403 });
  // WebSocket boshlovchisi shu qoidaga bo'ysunadi (canManageQuizOf).
  const { canManageQuizOf } = await import(new URL("server/services/quizzes.ts", projectRoot).href);
  assert.equal(canManageQuizOf("admin", "x", "y"), true);
  assert.equal(canManageQuizOf("moderator", "x", "x"), true);
  assert.equal(canManageQuizOf("moderator", "x", "y"), false, "Moderator boshqasining xonasini boshqara olmaydi");
  assert.equal(canManageQuizOf("user", "x", "x"), false);
  console.log("PASS: Moderator faqat o'z viktorinasini boshqaradi; boshqasinikida tahrir va xona ochish 403.");

  // Moderator o'z viktorinasini xona orqali ulashadi: havola orqali ko'rinadi, xona yopilgach yo'qoladi.
  const ownRoom = (await call(sessionsRoute.POST, `/api/v1/quizzes/${ownQuiz.id}/sessions`, { method: "POST", cookie: moderator.cookie, params: { id: ownQuiz.id }, expect: 201 })).payload.data;
  const ownRoomId = ownRoom.sessions[0].id;
  assert.equal((await call(quiz.GET, `/api/v1/quizzes/${ownQuiz.id}`, { cookie: g0.cookie, params: { id: ownQuiz.id } })).payload.data.id, ownQuiz.id, "Ochiq xona bor — havola orqali ko'rinadi");
  assert.equal(itemOf(await listOf(g0.cookie), ownQuiz.id), undefined, "Ro'yxatda hali yo'q");
  await call(endRoute.POST, `/api/v1/quizzes/${ownQuiz.id}/sessions/${ownRoomId}/end`, { method: "POST", cookie: moderator.cookie, params: { id: ownQuiz.id, sid: ownRoomId } });
  await call(quiz.GET, `/api/v1/quizzes/${ownQuiz.id}`, { cookie: g0.cookie, params: { id: ownQuiz.id }, expect: 404 });
  console.log("PASS: Yopilgan xona havola orqali ko'rinishni tugatadi; ommaga ochilmagan viktorina ro'yxatda yo'q.");

  // --- Jamoaviy xona -------------------------------------------------------
  const opened = (await call(sessionsRoute.POST, `/api/v1/quizzes/${made.id}/sessions`, { method: "POST", cookie: admin.cookie, params: { id: made.id }, expect: 201 })).payload.data;
  assert.equal(opened.sessions.length, 1);
  const [s1] = opened.sessions;
  assert.equal(s1.state, "lobby", "Yangi xona kutish holatida");
  assert.match(s1.code, /^\d{6}$/);
  assert.equal(s1.startedAt, null);
  assert.equal(s1.endedAt, null);
  assert.equal(s1.finishedAt, null);
  const twice = await call(sessionsRoute.POST, `/api/v1/quizzes/${made.id}/sessions`, { method: "POST", cookie: admin.cookie, params: { id: made.id }, expect: 400 });
  assert.equal(errorOf(twice), "Avval joriy xonani yoping: bir vaqtda faqat bitta xona ochiq bo'ladi.");
  await call(sessionsRoute.POST, `/api/v1/quizzes/${made.id}/sessions`, { method: "POST", cookie: user.cookie, params: { id: made.id }, expect: 403 });

  const linkView = (await call(quiz.GET, `/api/v1/quizzes/${made.id}`, { cookie: g0.cookie, params: { id: made.id } })).payload.data;
  assert.equal(linkView.isPublic, false);
  assert.deepEqual(linkView.questions, [], "Savollar yopiq");
  assert.equal(linkView.sessions[0].code, null, "Kod oddiy foydalanuvchiga ko'rinmaydi");
  assert.equal(linkView.sessions[0].state, "lobby");

  const j1 = (await call(joinRoute.POST, "/api/v1/quizzes/join", { method: "POST", cookie: user.cookie, body: { code: s1.code } })).payload.data;
  assert.deepEqual([j1.quizId, j1.sessionId, j1.status], [made.id, s1.id, "lobby"]);
  await call(joinRoute.POST, "/api/v1/quizzes/join", { method: "POST", body: { code: "000000" }, expect: 404 });
  await call(joinRoute.POST, "/api/v1/quizzes/join", { method: "POST", body: { code: "12ab" }, expect: 422 });
  const staffView = itemOf(await listOf(admin.cookie), made.id);
  assert.equal(staffView.sessions[0].code, s1.code, "Kod faqat boshqaruvchiga ko'rinadi");
  console.log("PASS: Jamoaviy xona: bir vaqtda bitta ochiq xona, kod faqat boshqaruvchiga, kod bo'yicha kirish kutish holatida.");

  // --- Ommaga ochish va yakka yechish: avval jamoaviy o'yin tugashi kerak -----
  const earlyPublish = await call(publishRoute.POST, `/api/v1/quizzes/${made.id}/publish`, { method: "POST", cookie: admin.cookie, params: { id: made.id }, body: { public: true }, expect: 400 });
  assert.equal(errorOf(earlyPublish), "Avval jamoaviy o'yin tugallanishi kerak.");
  await call(publishRoute.POST, `/api/v1/quizzes/${made.id}/publish`, { method: "POST", cookie: moderator.cookie, params: { id: made.id }, body: { public: true }, expect: 403 });
  await call(publishRoute.POST, `/api/v1/quizzes/${made.id}/publish`, { method: "POST", cookie: user.cookie, params: { id: made.id }, body: { public: true }, expect: 403 });
  await call(publishRoute.POST, `/api/v1/quizzes/${made.id}/publish`, { method: "POST", cookie: admin.cookie, params: { id: made.id }, body: { public: "ha" }, expect: 422 });

  const soloBeforeTeam = await call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: user.cookie, body: { quizId: made.id, correct: 1, total: 2 }, expect: 403 });
  assert.equal(errorOf(soloBeforeTeam), "Yakka yechish hozir ochiq emas.");
  const httpTeam = await call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: user.cookie, body: { quizId: made.id, sessionId: s1.id, correct: 2, total: 3 }, expect: 400 });
  assert.equal(errorOf(httpTeam), "Jamoaviy natija faqat jonli xonada saqlanadi.", "Jamoaviy natija HTTP orqali yozilmaydi");
  await call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: g0.cookie, body: { quizId: made.id, correct: 2, total: 3 }, expect: 401 });
  await call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: user.cookie, body: { quizId: made.id, correct: 4, total: 3 }, expect: 422 });
  console.log("PASS: Ommaga ochish jamoaviy o'yindan oldin rad etiladi; yakka yechish yopiq; natija HTTP orqali jamoaviy sifatida yozilmaydi.");

  // Jamoaviy o'yin (o'yin serveri natijasi bazaga shu yerda yoziladi): boshlangan, tugagan, natijalar saqlangan.
  const playedAt = new Date().toISOString();
  sqlite.prepare("UPDATE quiz_sessions SET started_at = ?, finished_at = ? WHERE id = ?").run(playedAt, playedAt, s1.id);
  const teamRow = sqlite.prepare("INSERT INTO quiz_results (id, quiz_id, session_id, user_id, correct, total, score, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  teamRow.run(`qr_t1_${suffix}`, made.id, s1.id, user.userId, 1, 2, 1200, "2026-12-04 10:00:00");
  assert.throws(() => teamRow.run(`qr_t2_${suffix}`, made.id, s1.id, user.userId, 2, 2, 2400, "2026-12-04 11:00:00"), /UNIQUE/, "Bir sessiyada ikkinchi jamoaviy natija yozilmaydi");

  const afterTeam = itemOf(await listOf(admin.cookie), made.id);
  assert.equal(afterTeam.teamDone, true, "Jamoaviy o'yin tugadi");
  assert.equal(afterTeam.soloOpen, true, "Jamoaviy o'yin tugagach yakka ochiladi");
  assert.equal(afterTeam.isPublic, false, "Ommaga ochiqlik alohida amal");
  assert.equal(afterTeam.sessions[0].state, "lobby", "O'yin tugagach xona yana kutish holatida");
  assert.equal(afterTeam.sessions[0].participants, 1, "Bir foydalanuvchi — bitta ishtirokchi");
  const stillClosed = await call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: user.cookie, body: { quizId: made.id, correct: 1, total: 2 }, expect: 403 });
  assert.equal(errorOf(stillClosed), "Yakka yechish hozir ochiq emas.", "Ommaga ochilmagan — yakka ham yopiq");
  console.log("PASS: Jamoaviy o'yin tugagach xona kutish holatiga qaytadi, yakka ochiladi, lekin ommaga ochiqlik alohida.");

  // Ommaga ochish: jamoaviy o'yin tugagach ruxsat etiladi; ro'yxatda hamma ko'radi.
  const published = (await call(publishRoute.POST, `/api/v1/quizzes/${made.id}/publish`, { method: "POST", cookie: admin.cookie, params: { id: made.id }, body: { public: true } })).payload.data;
  assert.equal(published.isPublic, true);
  const pubView = itemOf(await listOf(g0.cookie), made.id);
  assert.ok(pubView, "Ommaga ochilgach hamma ro'yxatda ko'radi");
  assert.equal(pubView.questions.length, 3, "Ommaga ochiq va yakka ochiq — savollar keladi");
  assert.equal(pubView.sessions[0].code, null);
  assert.equal(itemOf(await listOf(moderator.cookie), made.id).canManage, false, "Boshqa moderator ko'radi, boshqara olmaydi");

  sqlite.prepare("DELETE FROM books WHERE id=?").run(bookId);
  const afterBook = itemOf(await listOf(admin.cookie), made.id);
  assert.ok(afterBook && afterBook.bookId === null, "Kitob o'chsa, viktorina qoladi (kitobsiz)");

  const solo = (await call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: user.cookie, body: { quizId: made.id, correct: 2, total: 3 }, expect: 201 })).payload.data;
  assert.equal(solo.score, 1000, "Ball yuborilmasa (eski ilova) eng kami: 2 × 500");

  // Yopish har doim ruxsat etiladi: yopilgan viktorina ro'yxatdan yo'qoladi, yakka yechish to'xtaydi.
  const hidden = (await call(publishRoute.POST, `/api/v1/quizzes/${made.id}/publish`, { method: "POST", cookie: admin.cookie, params: { id: made.id }, body: { public: false } })).payload.data;
  assert.equal(hidden.isPublic, false);
  assert.equal(itemOf(await listOf(g0.cookie), made.id), undefined, "Yopilgan viktorina ro'yxatdan yo'qoladi");
  const closedSolo = await call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: user.cookie, body: { quizId: made.id, correct: 1, total: 3 }, expect: 403 });
  assert.equal(errorOf(closedSolo), "Yakka yechish hozir ochiq emas.");
  await call(publishRoute.POST, `/api/v1/quizzes/${made.id}/publish`, { method: "POST", cookie: admin.cookie, params: { id: made.id }, body: { public: true } });
  console.log("PASS: Ommaga ochish jamoaviy o'yin tugagach; yopish har doim mumkin; yakka natija faqat ommaga ochiq bo'lganda.");

  // --- Xonani yopish: faqat boshqaruvchi; yopilgan xonaga kirish rad etiladi ---
  await call(endRoute.POST, `/api/v1/quizzes/${made.id}/sessions/${s1.id}/end`, { method: "POST", cookie: moderator.cookie, params: { id: made.id, sid: s1.id }, expect: 403 });
  const ended = (await call(endRoute.POST, `/api/v1/quizzes/${made.id}/sessions/${s1.id}/end`, { method: "POST", cookie: admin.cookie, params: { id: made.id, sid: s1.id } })).payload.data;
  assert.equal(ended.sessions[0].state, "ended");
  assert.ok(ended.sessions[0].endedAt);
  const endedAgain = (await call(endRoute.POST, `/api/v1/quizzes/${made.id}/sessions/${s1.id}/end`, { method: "POST", cookie: admin.cookie, params: { id: made.id, sid: s1.id } })).payload.data;
  assert.equal(endedAgain.sessions[0].endedAt, ended.sessions[0].endedAt, "Qayta yopish vaqtni o'zgartirmaydi");
  const closedJoin = await call(joinRoute.POST, "/api/v1/quizzes/join", { method: "POST", body: { code: s1.code }, expect: 400 });
  assert.equal(errorOf(closedJoin), "Bu xona yopilgan.");
  console.log("PASS: Xonani faqat boshqaruvchi yopadi; yopilgach kod bo'yicha kirish rad etiladi.");

  // Yopilgandan keyin yangi xona ochiladi; natijasi bor xona o'chirilmaydi.
  const reopened = (await call(sessionsRoute.POST, `/api/v1/quizzes/${made.id}/sessions`, { method: "POST", cookie: admin.cookie, params: { id: made.id }, expect: 201 })).payload.data;
  assert.equal(reopened.sessions.length, 2);
  const s2 = reopened.sessions.find((x) => x.id !== s1.id);
  assert.equal(s2.state, "lobby");
  assert.notEqual(s2.code, s1.code, "Har bir xonaning o'z kodi bor");
  assert.equal(reopened.sessions.find((x) => x.id === s1.id).state, "ended");

  const keptRefused = await call(sessionRoute.DELETE, `/api/v1/quizzes/${made.id}/sessions/${s1.id}`, { method: "DELETE", cookie: admin.cookie, params: { id: made.id, sid: s1.id }, expect: 400 });
  assert.equal(errorOf(keptRefused), "Bu xonada natijalar bor, shuning uchun o'chirib bo'lmaydi.");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM quiz_results WHERE session_id = ?").get(s1.id).n, 1, "Natijasi bor xona saqlanadi");
  await call(sessionRoute.DELETE, `/api/v1/quizzes/${made.id}/sessions/${s2.id}`, { method: "DELETE", cookie: user.cookie, params: { id: made.id, sid: s2.id }, expect: 403 });
  const afterDrop = (await call(sessionRoute.DELETE, `/api/v1/quizzes/${made.id}/sessions/${s2.id}`, { method: "DELETE", cookie: admin.cookie, params: { id: made.id, sid: s2.id } })).payload.data;
  assert.equal(afterDrop.sessions.length, 1);
  assert.equal(afterDrop.sessions[0].id, s1.id);
  await call(joinRoute.POST, "/api/v1/quizzes/join", { method: "POST", body: { code: s2.code }, expect: 404 });
  console.log("PASS: Yopilgandan keyin yangi xona; natijasi bor xona o'chmaydi; natijasiz xona boshqaruvchi tomonidan o'chadi.");

  // Natijalar tarixi: faqat kirganlarga; jamoaviy va yakka alohida.
  await call(historyRoute.GET, `/api/v1/quizzes/${made.id}/results`, { params: { id: made.id }, expect: 401 });
  const history = (await call(historyRoute.GET, `/api/v1/quizzes/${made.id}/results`, { cookie: user.cookie, params: { id: made.id } })).payload.data;
  assert.equal(history.sessions.length, 1);
  assert.equal(history.sessions[0].sessionId, s1.id);
  assert.equal(history.sessions[0].run, 1);
  assert.equal(history.sessions[0].participants, 1);
  assert.equal(history.sessions[0].rows.length, 1, "Bir foydalanuvchi bir o'tkazishda bitta qator");
  assert.equal(history.sessions[0].rows[0].score, 1200, "Jamoaviy o'yin natijasi");
  assert.equal(history.solo.length, 1);
  assert.equal(history.solo[0].score, 1000, "Yakka natija jamoaviydan alohida");
  console.log("PASS: Natijalar tarixi: faqat kirganlarga, jamoaviy va yakka alohida.");

  // --- Eski «jamoaviy va yakka» viktorina (team_required = 0): o'z eski qoidasi ---
  const legacy = (await call(quizzes.POST, "/api/v1/quizzes", { method: "POST", cookie: admin.cookie, body: { ...valid, title: "Eski yakka" }, expect: 201 })).payload.data;
  sqlite.prepare("UPDATE quizzes SET team_required = 0, play_mode = 'group_solo', is_public = 1 WHERE id = ?").run(legacy.id);
  const legacySeen = itemOf(await listOf(g0.cookie), legacy.id);
  assert.equal(legacySeen.soloPossible, true);
  assert.equal(legacySeen.soloOpen, true, "Eski qoida: jamoaviy xona bo'lmasa yakka ochiq");
  assert.equal(legacySeen.questions.length, 2, "Ochiq va yakka ochiq — savollar keladi");

  const lockedLegacy = (await call(quizzes.POST, "/api/v1/quizzes", { method: "POST", cookie: admin.cookie, body: { ...valid, title: "Eski qulflangan" }, expect: 201 })).payload.data;
  sqlite.prepare("UPDATE quizzes SET team_required = 0, play_mode = 'group_solo', is_public = 1, solo_opens_at = ? WHERE id = ?").run(new Date(Date.now() + 2 * 86400_000).toISOString(), lockedLegacy.id);
  const lockedSeen = itemOf(await listOf(g0.cookie), lockedLegacy.id);
  assert.equal(lockedSeen.soloOpen, false, "Eski qoida: belgilangan vaqt hali kelmagan");
  assert.deepEqual(lockedSeen.questions, [], "Savollar yopiq");
  await call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: user.cookie, body: { quizId: lockedLegacy.id, correct: 1, total: 2 }, expect: 403 });
  sqlite.prepare("UPDATE quizzes SET solo_opens_at = ? WHERE id = ?").run(new Date(Date.now() - 60_000).toISOString(), lockedLegacy.id);
  assert.equal(itemOf(await listOf(g0.cookie), lockedLegacy.id).soloOpen, true, "Vaqt kelganda yakka ochiladi");
  await call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: user.cookie, body: { quizId: lockedLegacy.id, correct: 1, total: 2 }, expect: 201 });
  console.log("PASS: Eski viktorina: yakka vaqti kelguncha yopiq, keyin ochiladi.");

  // Yakka natija: ball oralig'i, sessionId har doim null (jamoaviy emas).
  const post = (b, expect = 201) => call(resultsRoute.POST, "/api/v1/quizzes/results", { method: "POST", cookie: user.cookie, body: { quizId: legacy.id, sessionId: null, total: 3, ...b }, expect });
  assert.equal((await post({ correct: 2, score: 1700 })).payload.data.score, 1700, "Mijoz balli imkoniyat oralig'ida bo'lsa, o'zgarmaydi");
  assert.equal((await post({ correct: 2, score: 60000 })).payload.data.score, 2050, "Oralig'idan oshgan ball eng ko'p mumkin bo'lganiga tushiriladi (1000 + 1050)");
  assert.equal((await post({ correct: 2, score: 10 })).payload.data.score, 1000, "Juda kam ball ham eng kamiga ko'tariladi");
  assert.equal((await post({ correct: 0, score: 900 })).payload.data.score, 0, "To'g'ri javobsiz ball 0");
  await post({ correct: 2, score: -5 }, 422);
  await post({ correct: 2, score: 1.5 }, 422);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM quiz_results WHERE quiz_id=? AND session_id IS NOT NULL").get(legacy.id).n, 0, "Mijoz yuborgan natija har doim yakka");
  const legacyHistory = (await call(historyRoute.GET, `/api/v1/quizzes/${legacy.id}/results`, { cookie: user.cookie, params: { id: legacy.id } })).payload.data;
  assert.deepEqual(legacyHistory.sessions, [], "Yakka natijalar sessiyalarga aralashmaydi");
  assert.equal(legacyHistory.solo[0].score, 1700, "Yakkada birinchi urinish (1700) qoladi");
  console.log("PASS: Yakka natija: ball oralig'i, sessionId har doim yakka, birinchi urinish tarixda.");

  // O'chirish
  await call(quiz.DELETE, `/api/v1/quizzes/${made.id}`, { method: "DELETE", cookie: user.cookie, params: { id: made.id }, expect: 403 });
  await call(quiz.DELETE, `/api/v1/quizzes/${made.id}`, { method: "DELETE", cookie: admin.cookie, params: { id: made.id } });
  assert.equal(itemOf(await listOf(admin.cookie), made.id), undefined);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM quiz_questions WHERE quiz_id=?").get(made.id).n, 0, "Savollar ham o'chdi");
  console.log("PASS: O'chirish: oddiy foydalanuvchi 403; boshqaruvchi o'chiradi, savollar bilan birga.");

  console.log("\nHAMMASI O'TDI: viktorinalar.");
} finally {
  const ids = [...created];
  if (ids.length) {
    const ph = ids.map(() => "?").join(",");
    sqlite.prepare(`DELETE FROM quizzes WHERE created_by IN (${ph})`).run(...ids);
    for (const table of ["user_sessions", "user_passwords", "auth_accounts"]) sqlite.prepare(`DELETE FROM ${table} WHERE user_id IN (${ph})`).run(...ids);
    sqlite.prepare(`DELETE FROM users WHERE id IN (${ph})`).run(...ids);
  }
  console.log(`Tozalandi: ${ids.length} ta foydalanuvchi.`);
}
