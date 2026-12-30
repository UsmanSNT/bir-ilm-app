/**
 * Bot orqali Telegram bilan kirish: webhook, raqam tasdig'i, sessiya, 2FA va suiiste'mol holatlari.
 * Telegram o'rnida soxta server ishlaydi. Ishga tushirish: `node tests/telegram-login-v1.mjs`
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

process.env.PUBLIC_URL = "https://birilm.uz";
process.env.TELEGRAM_BOT_TOKEN = "123456:sinov-token";
process.env.TELEGRAM_BOT_USERNAME = "sinov_bot";
process.env.GOOGLE_CLIENT_ID = "sinov-client";
process.env.GOOGLE_CLIENT_SECRET = "sinov-secret";
delete process.env.TELEGRAM_API_BASE;

const session = await load("app/api/v1/auth/session/route.ts");
const start = await load("app/api/v1/auth/telegram-login/route.ts");
const redeem = await load("app/api/v1/auth/telegram-login/redeem/route.ts");
const webhook = await load("app/api/telegram/webhook/route.ts");
const twoFactor = await load("app/api/v1/auth/two-factor/route.ts");
const verify = await load("app/api/v1/auth/two-factor/verify/route.ts");
const googleStart = await load("app/api/auth/google/route.ts");
const googleBack = await load("app/api/auth/google/callback/route.ts");
const { ensureTelegramWebhook, webhookSecret } = await load("server/services/telegram-bot.ts");

const ORIGIN = "https://birilm.uz";
const created = new Set();
let ip = 0;

/** Soxta Telegram: webhook holati va bot yuborgan so'rovlar. */
const bot = { info: { url: "", pending_update_count: 0 }, sent: [], down: false };
const google = { claims: {} };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const text = String(url);
  if (text === "https://oauth2.googleapis.com/token") {
    const jwt = ["{}", JSON.stringify(google.claims), ""].map((part) => Buffer.from(part).toString("base64url")).join(".");
    return Response.json({ id_token: jwt });
  }
  const method = /^https:\/\/api\.telegram\.org\/bot123456:sinov-token\/(\w+)$/.exec(text)?.[1];
  assert.ok(method, `kutilmagan so'rov: ${text}`);
  if (bot.down) throw new TypeError("fetch failed");
  const body = JSON.parse(init.body);
  bot.sent.push({ method, body });
  if (method === "getWebhookInfo") return Response.json({ ok: true, result: bot.info });
  if (method === "setWebhook") bot.info = { url: body.url, allowed_updates: body.allowed_updates, pending_update_count: 0 };
  return Response.json({ ok: true, result: true });
};

async function call(handler, path, { expect = 200, method = "POST", body, cookie, headers = {} } = {}) {
  const response = await handler(new Request(`${ORIGIN}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "X-Forwarded-For": `10.1.0.${++ip % 250}`, ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const text = await response.text();
  assert.equal(response.status, expect, `${method} ${path} → ${response.status}: ${text}`);
  const cookies = response.headers.getSetCookie().map((line) => line.split(";")[0]);
  return { response, data: text ? JSON.parse(text).data : null, cookie: cookies.find((line) => /^bir_reader=.+/.test(line)) ?? null, cookies };
}

const hex = (bytes) => Buffer.from(bytes).toString("hex");
const sha256 = async (text) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

async function guest() {
  const { data, cookie } = await call(session.POST, "/api/v1/auth/session", { body: { platform: "web" }, expect: 201 });
  created.add(data.userId);
  return { userId: data.userId, cookie };
}
const viewer = async (cookie) => (await call(session.GET, "/api/v1/auth/session", { method: "GET", cookie })).data;

async function begin(cookie, headers, intent) {
  const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
  const { data } = await call(start.POST, "/api/v1/auth/telegram-login", { cookie, headers, body: { challenge: await sha256(verifier), ...(intent ? { intent } : {}) }, expect: 201 });
  return { ...data, verifier };
}
const finish = (cookie, login, { body, ...options } = {}) =>
  call(redeem.POST, "/api/v1/auth/telegram-login/redeem", { cookie, body: { code: login.code, verifier: login.verifier, ...body }, ...options });

const secret = await webhookSecret(process.env.TELEGRAM_BOT_TOKEN);
const update = (body, header = secret, expect = 200) => call(webhook.POST, "/api/telegram/webhook", { body, expect, headers: { "X-Telegram-Bot-Api-Secret-Token": header } });
const person = (id, first_name = "Sinov") => ({ id, first_name, last_name: "Odam", is_bot: false });
const press = (login, from, choice) => update({ update_id: 2, callback_query: { id: "q", from, data: `l:${login.code}:${choice}`, message: { message_id: 5, chat: { id: from.id, type: "private" } } } });
const message = (from, text, type = "private") => update({ update_id: 1, message: { message_id: 1, chat: { id: from.id, type }, from, text } });
const last = (method) => bot.sent.filter((item) => item.method === method).at(-1)?.body;

try {
  // ── Webhook o'zi ulanadi, bir marta ──
  const g = await guest();
  const first = await begin(g.cookie);
  assert.deepEqual(last("setWebhook"), { url: "https://birilm.uz/api/telegram/webhook", secret_token: secret, allowed_updates: ["message", "callback_query"] });
  assert.equal(first.url, `https://t.me/sinov_bot?start=${first.code}`);
  assert.ok(first.number >= 10 && first.number <= 99);
  assert.ok(!JSON.stringify(sqlite.prepare("SELECT * FROM login_codes").all()).includes(first.code), "kod bazada ochiq turmaydi");
  await begin(g.cookie);
  assert.equal(bot.sent.filter((item) => item.method === "setWebhook").length, 1);
  console.log("PASS: webhook o'zi ulanadi va qayta-qayta so'ralmaydi.");

  // ── Oddiy kirish ──
  const ali = person(900001, "Ali");
  assert.deepEqual((await finish(g.cookie, first)).data, { waiting: true });
  await message(ali, `/start ${first.code}`);
  const keyboard = last("sendMessage").reply_markup.inline_keyboard;
  assert.equal(new Set(keyboard[0].map((button) => button.text)).size, 3);
  assert.ok(keyboard[0].some((button) => button.text === String(first.number)));
  for (const button of keyboard.flat()) assert.ok(button.callback_data.length <= 64);
  assert.ok(!last("sendMessage").text.includes(String(first.number)), "bot to'g'ri raqamni aytib qo'ymaydi");
  await press(first, ali, first.number);
  assert.match(last("editMessageText").text, /Tasdiqlandi/);
  const signed = await finish(g.cookie, first);
  assert.equal(signed.data.userId, g.userId, "mehmon ma'lumoti hisobga o'tadi");
  assert.equal(signed.data.token, null, "webga token berilmaydi, faqat cookie");
  const me = await viewer(signed.cookie);
  assert.equal(me.signedIn, true);
  assert.equal(me.name, "Ali Odam");
  await finish(g.cookie, first, { expect: 400 });
  console.log("PASS: raqam tanlangach hisob ochiladi, kod bir martalik.");

  // ── Ikkinchi marta: boshqa qurilma, o'sha hisob (telefon raqamisiz) ──
  const phone = await guest();
  const again = await begin(phone.cookie, { "X-Client-Platform": "android" });
  await message(ali, `/start ${again.code}`);
  assert.match(last("sendMessage").text, /ilovasida/);
  await press(again, ali, again.number);
  const second = await finish(phone.cookie, again, { body: { wantToken: true } });
  assert.equal(second.data.userId, g.userId);
  assert.match(second.data.token, /^[a-f0-9]{64}$/);
  console.log("PASS: qayta kirish o'sha hisobni ochadi, ilova token oladi.");

  // ── «Kirish» yorlig'i: ro'yxatdan o'tmagan hisobga akkaunt ochilmaydi ──
  const known = await guest();
  const knownLogin = await begin(known.cookie, {}, "login");
  await press(knownLogin, ali, knownLogin.number);
  assert.equal((await finish(known.cookie, knownLogin)).data.userId, g.userId, "ro'yxatdan o'tgan hisobga kiradi");
  const stranger = await guest();
  const strange = person(900009, "Notanish");
  const refused = await begin(stranger.cookie, {}, "login");
  await press(refused, strange, refused.number);
  const answer = await finish(stranger.cookie, refused);
  assert.match(answer.data.unregistered, /ro‘yxatdan o‘tmagan/);
  assert.equal(answer.cookie, null);
  assert.equal((await viewer(stranger.cookie)).signedIn, false);
  assert.equal(sqlite.prepare("SELECT count(*) AS c FROM auth_accounts WHERE subject = '900009'").get().c, 0);
  const joined = await begin(stranger.cookie, {}, "register");
  await press(joined, strange, joined.number);
  assert.equal((await finish(stranger.cookie, joined)).data.userId, stranger.userId, "ro'yxatdan o'tish hisob ochadi");
  console.log("PASS: «Kirish» notanish Telegram hisobiga akkaunt ochmaydi, «Ro'yxatdan o'tish» ochadi.");

  // ── Suiiste'mol ──
  const attacker = await guest();
  const victim = person(900002, "Vali");
  const wrong = await begin(attacker.cookie);
  await message(victim, `/start ${wrong.code}`);
  await press(wrong, victim, wrong.number === 99 ? 98 : wrong.number + 1);
  assert.match(last("editMessageText").text, /mos kelmadi/);
  await finish(attacker.cookie, wrong, { expect: 400 });
  await press(wrong, victim, wrong.number);
  assert.match(last("editMessageText").text, /eskirgan/);

  const cancelled = await begin(attacker.cookie);
  await press(cancelled, victim, "x");
  await finish(attacker.cookie, cancelled, { expect: 400 });

  const stolen = await begin(phone.cookie);
  await press(stolen, victim, stolen.number);
  await finish(attacker.cookie, stolen, { expect: 400 });
  await finish(phone.cookie, { ...stolen, verifier: "0".repeat(64) }, { expect: 400 });
  assert.ok((await finish(phone.cookie, stolen)).data.userId, "begona urinish haqiqiy qurilmani buzmaydi");

  const stale = await begin(attacker.cookie);
  sqlite.prepare("UPDATE login_codes SET expires_at = '2020-01-01T00:00:00.000Z' WHERE code_hash = ?").run(await sha256(`bot:${stale.code}`));
  await message(victim, `/start ${stale.code}`);
  assert.match(last("sendMessage").text, /eskirgan/);
  await finish(attacker.cookie, stale, { expect: 400 });
  assert.equal((await viewer(attacker.cookie)).signedIn, false);
  console.log("PASS: noto'g'ri raqam, bekor qilish, begona qurilma va eskirgan so'rov hisob ochmaydi.");

  // ── Webhook himoyasi va keraksiz yangiliklar ──
  const forged = await begin(attacker.cookie);
  const body = { callback_query: { id: "q", from: ali, data: `l:${forged.code}:${forged.number}` } };
  await update(body, "soxta", 404);
  await update(body, "", 404);
  assert.deepEqual((await finish(attacker.cookie, forged)).data, { waiting: true });
  const before = bot.sent.length;
  await message(ali, `/start ${forged.code}`, "group");
  await message(ali, "salom");
  await update({ update_id: 9, poll: {} });
  await update("buzuq");
  assert.equal(bot.sent.length, before);
  await message(ali, "/start");
  assert.match(last("sendMessage").text, /Bir Ilm boti/);
  console.log("PASS: siri noto'g'ri webhook rad etiladi, begona xabarlar e'tiborsiz.");

  // ── Ikki bosqichli himoya saqlanadi ──
  await call(twoFactor.PUT, "/api/v1/auth/two-factor", { method: "PUT", cookie: signed.cookie, body: { code: "maxfiy-kod-77" } });
  const guarded = await guest();
  const third = await begin(guarded.cookie);
  await press(third, ali, third.number);
  const pending = await finish(guarded.cookie, third);
  assert.equal(pending.data.twoFactor, true);
  assert.equal(pending.cookie, null);
  await call(verify.POST, "/api/v1/auth/two-factor/verify", { cookie: guarded.cookie, body: { code: "xato-kod", challenge: pending.data.challenge }, expect: 401 });
  const passed = await call(verify.POST, "/api/v1/auth/two-factor/verify", { cookie: guarded.cookie, body: { code: "maxfiy-kod-77", challenge: pending.data.challenge } });
  assert.equal(passed.data.userId, g.userId);
  console.log("PASS: xavfsizlik kodi bot orqali ham so'raladi.");

  // ── Bot ishlamasa: 503, mijoz eski usulga o'tadi ──
  const later = Date.now() + 6 * 60_000;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  bot.info = { url: "https://boshqa.example/hook", pending_update_count: 0 };
  assert.equal(await ensureTelegramWebhook(token, ORIGIN, later), false);
  assert.equal(bot.info.url, "https://boshqa.example/hook", "begona webhook buzilmaydi");
  bot.info = { url: "https://birilm.uz/api/telegram/webhook", allowed_updates: ["message", "callback_query"], pending_update_count: 3, last_error_date: Math.floor(Date.now() / 1000) - 5, last_error_message: "Connection timed out" };
  assert.equal(await ensureTelegramWebhook(token, ORIGIN, later), false);
  assert.equal(await ensureTelegramWebhook(token, "http://127.0.0.1:8787", later), false);
  bot.down = true;
  await call(start.POST, "/api/v1/auth/telegram-login", { cookie: guarded.cookie, body: { challenge: "a".repeat(64) }, expect: 503 });
  bot.down = false;
  bot.info = { url: "", pending_update_count: 0 };
  assert.ok((await begin(guarded.cookie)).code, "bot tiklangach yana ishlaydi");
  console.log("PASS: bot ulanmagan holatlar aniqlanadi.");

  // ── Google: kalitlar bo'lsa to'liq ishlaydi ──
  const newcomer = await guest();
  const away = await call(googleStart.GET, "/api/auth/google?intent=register", { method: "GET", cookie: newcomer.cookie, expect: 302 });
  const target = new URL(away.response.headers.get("location"));
  assert.equal(target.origin + target.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(target.searchParams.get("redirect_uri"), "https://birilm.uz/api/auth/google/callback");
  const state = target.searchParams.get("state");
  google.claims = { iss: "https://accounts.google.com", aud: "sinov-client", exp: Date.now() / 1000 + 600, sub: "g-900", email: "sinov-google@example.com", email_verified: true, name: "Google Odam" };
  const cookies = [newcomer.cookie, ...away.cookies].join("; ");
  const back = await call(googleBack.GET, `/api/auth/google/callback?code=abc&state=${encodeURIComponent(state)}`, { method: "GET", cookie: cookies, expect: 302 });
  assert.equal(back.response.headers.get("location"), "https://birilm.uz/?login=ok");
  assert.deepEqual((await viewer(back.cookie)).accounts, [{ provider: "google", label: "sinov-google@example.com" }]);
  const bad = await call(googleBack.GET, "/api/auth/google/callback?code=abc&state=begona", { method: "GET", cookie: cookies, expect: 302 });
  assert.match(bad.response.headers.get("location"), /login=error/);
  console.log("PASS: Google bilan kirish: yo'naltirish, qaytish, begona holat rad etiladi.");
} finally {
  globalThis.fetch = realFetch;
  for (const id of created) sqlite.prepare("DELETE FROM users WHERE id = ?").run(id);
}
