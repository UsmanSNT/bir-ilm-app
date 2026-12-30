/**
 * Hisobni o'chirish, kitobxonni bloklash va shikoyat (Google Play talablari).
 * Ishga tushirish: `node tests/account-delete-v1.mjs`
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
const login = await load("app/api/v1/auth/login/route.ts");
const account = await load("app/api/v1/auth/account/route.ts");
const blocks = await load("app/api/v1/blocks/route.ts");
const reports = await load("app/api/v1/reports/route.ts");
const reactions = await load("app/api/v1/community/reactions/route.ts");
const social = await load("app/api/social/route.ts");
const feed = await load("app/api/v1/feed/route.ts");
const store = await load("server/services/store.ts");
const roles = await load("server/services/roles.ts");
const { hashPassword } = await load("server/auth/passwords.ts");
const { getDb } = await load("server/db/client.ts");

const ORIGIN = "http://127.0.0.1:8787";
const PASSWORD = "Sinov-parol-12345";
const run = `${process.pid}${Date.now()}`;

async function call(handler, path, { expect = 200, method = "GET", body, cookie } = {}) {
  const response = await handler(new Request(`${ORIGIN}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const payload = await response.json();
  assert.equal(response.status, expect, `${method} ${path} → ${response.status}: ${JSON.stringify(payload)}`);
  return { payload, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

async function member(name) {
  const email = `${name.toLowerCase()}${run}@example.com`;
  const { payload, cookie } = await call(register.POST, "/api/v1/auth/register", { method: "POST", expect: 201, body: { name, email, password: PASSWORD } });
  return { id: payload.data.userId, cookie, email, name };
}
const act = (who, body, expect = 200) => call(social.POST, "/api/social", { method: "POST", cookie: who.cookie, body, expect });
const lenta = async (who, query = "") => (await call(social.GET, `/api/social${query}`, { cookie: who.cookie })).payload;
const remove = (who, body, expect = 200) => call(account.DELETE, "/api/v1/auth/account", { method: "DELETE", cookie: who.cookie, body, expect });
const count = (sql, ...args) => sqlite.prepare(sql).get(...args).n;

const ali = await member("Ali");
const vali = await member("Vali");
await act(ali, { type: "post", book: "", body: `Ali posti ${run}` });
await act(vali, { type: "post", book: "", body: `Vali posti ${run}` });
const postOf = (who) => sqlite.prepare("SELECT id FROM reading_posts WHERE user_id=?").get(who.id).id;
const [aliPost, valiPost] = [postOf(ali), postOf(vali)];
await act(vali, { type: "reply", postId: aliPost, body: "Vali izohi" });
await act(ali, { type: "follow", target: vali.id, follow: true });

// ── Bloklash ──
await call(blocks.PUT, "/api/v1/blocks", { method: "PUT", cookie: ali.cookie, body: { userId: vali.id, blocked: true } });
let seen = await lenta(ali);
assert.equal(seen.posts.some((p) => p.id === valiPost), false, "bloklangan posti ko'rinmaydi");
assert.equal(seen.posts.find((p) => p.id === aliPost).replies.length, 0, "bloklangan izohi ko'rinmaydi");
assert.equal(seen.following.includes(vali.id), false, "obuna uziladi");
assert.equal((await lenta(ali, "?sort=hot")).posts.some((p) => p.id === valiPost), false);
const v1 = (await call(feed.GET, "/api/v1/feed", { cookie: ali.cookie })).payload.data.items;
assert.equal(v1.some((p) => p.id === valiPost), false, "v1 lentada ham");
assert.equal((await lenta(vali)).posts.some((p) => p.id === aliPost), true, "bloklangan odam uchun lenta o'zgarmaydi");
await act(vali, { type: "reply", postId: aliPost, body: "Yana" }, 403);
await act(vali, { type: "follow", target: ali.id, follow: true }, 403);
await call(reactions.POST, "/api/v1/community/reactions", { method: "POST", cookie: vali.cookie, expect: 403, body: { postId: aliPost, emoji: "❤️" } });
await call(blocks.PUT, "/api/v1/blocks", { method: "PUT", cookie: ali.cookie, expect: 400, body: { userId: ali.id, blocked: true } });
const { payload: list } = await call(blocks.GET, "/api/v1/blocks", { cookie: ali.cookie });
assert.deepEqual(list.data.items.map((u) => u.name), ["Vali"]);
await call(blocks.PUT, "/api/v1/blocks", { method: "PUT", cookie: ali.cookie, body: { userId: vali.id, blocked: false } });
seen = await lenta(ali);
assert.equal(seen.posts.some((p) => p.id === valiPost), true, "blokdan chiqqach qaytadi");
console.log("PASS: Bloklash: post va izoh yashiriladi, obuna uziladi, bloklangan yoza olmaydi, qaytarib ochiladi.");

// ── Shikoyat ──
const replyId = sqlite.prepare("SELECT id FROM post_replies WHERE user_id=?").get(vali.id).id;
await call(reports.POST, "/api/v1/reports", { method: "POST", cookie: ali.cookie, expect: 201, body: { target: "reply", id: replyId, reason: "Haqorat", block: true } });
const appeal = sqlite.prepare("SELECT kind, scope, body FROM appeals WHERE user_id=?").get(ali.id);
assert.deepEqual([appeal.kind, appeal.scope], ["complaint", "site"]);
assert.match(appeal.body, /Post izohi: Vali[\s\S]*Vali izohi[\s\S]*Haqorat/);
assert.equal(count("SELECT count(*) n FROM user_blocks WHERE user_id=? AND blocked_id=?", ali.id, vali.id), 1);
await call(reports.POST, "/api/v1/reports", { method: "POST", cookie: vali.cookie, expect: 400, body: { target: "reply", id: replyId } });
await call(reports.POST, "/api/v1/reports", { method: "POST", cookie: ali.cookie, expect: 404, body: { target: "bookComment", id: "99999999" } });
await call(reports.POST, "/api/v1/reports", { method: "POST", expect: 401, body: { target: "talk", id: vali.id } });
console.log("PASS: Shikoyat adminlarga matni bilan tushadi; o'ziga, mavjud bo'lmaganga va mehmondan qabul qilinmaydi.");

// ── Hisobni o'chirish: himoya ──
await call(account.DELETE, "/api/v1/auth/account", { method: "DELETE", expect: 401, body: { confirm: true } });
await remove(vali, { password: PASSWORD }, 422);
await remove(vali, { confirm: true, password: "xato-parol-1" }, 400);
sqlite.prepare("UPDATE users SET role='admin' WHERE id=?").run(vali.id);
await remove(vali, { confirm: true, password: PASSWORD }, 400);
sqlite.prepare("UPDATE users SET role='user' WHERE id=?").run(vali.id);
assert.equal(count("SELECT count(*) n FROM reading_posts WHERE user_id=?", vali.id), 1, "rad etilganda hech narsa o'chmaydi");

// ── Hisobni o'chirish: ma'lumot ──
// Foydalanuvchiga bog'langan HAR BIR jadvalga bittadan qator qo'yiladi: yangi jadval qo'shilib, o'chirish unutilsa — test yiqiladi.
const order = (id, status) => sqlite.prepare("INSERT INTO store_orders (id,user_id,name,phone,address,payment,status,total) VALUES (?,?,?,?,?,'cash',?,100)").run(id, vali.id, "Vali Valiyev", "010-1111-2222", "Seul", status);
order(`done-${run}`, "delivered");
order(`open-${run}`, "confirmed");
const message = sqlite.prepare("INSERT INTO store_messages (user_id,sender,sender_id,body,order_id) VALUES (?,'user',?,?,?)");
message.run(vali.id, vali.id, "umumiy", null);
message.run(vali.id, vali.id, "ochiq buyurtma", `open-${run}`);
const KEEP = new Set(["store_orders", "store_messages", "live_sessions", "live_recordings"]);
sqlite.exec("PRAGMA foreign_keys=OFF");
const links = [];
for (const { name } of sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
  const columns = sqlite.prepare(`PRAGMA table_info("${name}")`).all();
  const soleKey = columns.filter((c) => c.pk).length === 1; // yagona INTEGER kalitni SQLite o'zi beradi
  for (const key of sqlite.prepare(`PRAGMA foreign_key_list("${name}")`).all()) {
    if (key.table !== "users" || KEEP.has(name)) continue;
    links.push([name, key.from]);
    if (name === "shops" || count(`SELECT count(*) n FROM "${name}" WHERE "${key.from}"=?`, vali.id)) continue;
    const need = columns.filter((c) => c.name === key.from || ((c.notnull || c.pk) && c.dflt_value === null && !(c.pk && soleKey && c.type.toLowerCase() === "integer")));
    const value = (c) => (c.name === key.from ? vali.id : /int|real/i.test(c.type) ? 1 : `x-${name}-${key.from}-${run}`);
    sqlite.prepare(`INSERT INTO "${name}" (${need.map((c) => `"${c.name}"`).join(",")}) VALUES (${need.map(() => "?").join(",")})`).run(...need.map(value));
  }
}
sqlite.exec("PRAGMA foreign_keys=ON");
assert.ok(links.length > 25, `bog'langan ustunlar: ${links.length}`);
sqlite.prepare("UPDATE user_security_codes SET hash=? WHERE user_id=?").run(await hashPassword("maxfiy-kod-1"), vali.id);
await remove(vali, { confirm: true, password: PASSWORD, code: "boshqa-kod" }, 400);
await remove(vali, { confirm: true, password: PASSWORD, code: "maxfiy-kod-1" });
const left = links.filter(([table, column]) => count(`SELECT count(*) n FROM "${table}" WHERE "${column}"=?`, vali.id)).map((l) => l.join("."));
assert.deepEqual(left, [], "o'chirilgan hisobning ma'lumoti qolgan jadvallar");
assert.equal(count("SELECT count(*) n FROM post_views WHERE viewer_id=?", vali.id), 0);
const row = sqlite.prepare("SELECT * FROM users WHERE id=?").get(vali.id);
assert.deepEqual([row.status, row.name, row.email, row.username, row.role], ["deleted", "O‘chirilgan hisob", null, null, "user"]);
console.log(`PASS: O'chirish parol va tasdiq so'raydi; ${links.length} ta bog'lanishning hammasi tozalanadi.`);

// ── Buyurtmalar ──
const orderRow = (id) => sqlite.prepare("SELECT name, phone, address, total FROM store_orders WHERE id=?").get(id);
assert.deepEqual({ ...orderRow(`done-${run}`) }, { name: "O‘chirilgan hisob", phone: "", address: "", total: 100 });
assert.equal(orderRow(`open-${run}`).phone, "010-1111-2222", "ochiq buyurtma yetkazilishi kerak");
const texts = () => sqlite.prepare("SELECT body FROM store_messages WHERE user_id=?").all(vali.id).map((m) => m.body);
assert.deepEqual(texts(), ["ochiq buyurtma"]);
const db = await getDb();
await store.setOrderStatus(db, "main", `open-${run}`, "delivered", ali.id);
assert.equal(orderRow(`open-${run}`).phone, "", "yakunlangach tozalanadi");
assert.deepEqual(texts(), []);
console.log("PASS: Yakunlangan buyurtmada faqat hisob-kitob qoladi; ochig'i yakunlangach tozalanadi.");

// ── Keyin ──
await call(login.POST, "/api/v1/auth/login", { method: "POST", expect: 401, body: { login: vali.email, password: PASSWORD } });
const { payload: after } = await call(session.GET, "/api/v1/auth/session", { cookie: vali.cookie });
assert.equal(after.data.signedIn, false);
assert.notEqual(after.data.userId, vali.id, "eski cookie yangi mehmon bo'ladi");
sqlite.prepare("UPDATE users SET role='admin' WHERE id=?").run(ali.id);
await assert.rejects(roles.setUserStatus(db, ali.id, vali.id, { status: "active", reason: "" }), /tiklab bo'lmaydi/);
const again = await member("Vali");
assert.notEqual(again.id, vali.id, "shu email bilan yangi hisob ochsa bo'ladi");
console.log("PASS: Eski kirish ishlamaydi, admin tiklay olmaydi, shu email bilan yangidan ro'yxatdan o'tiladi.");
console.log("\nHAMMASI O'TDI: hisobni o'chirish, bloklash, shikoyat.");
