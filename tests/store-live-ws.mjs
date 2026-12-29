/**
 * Do'kon chatining jonli yangilanishi: haqiqiy WebSocket serveri va bazaga qarshi.
 * Xaridor faqat o'z yozishmasi haqida, xodim — barchasi haqida belgi oladi; matn yuborilmaydi.
 * Ishga tushirish: `node tests/store-live-ws.mjs`
 */
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

process.env.STORE_LIVE_TICK_MS = "100";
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
    if (specifier.startsWith(".") && /\.tsx?$/.test(context.parentURL ?? "")) return next(withExtension(new URL(specifier, context.parentURL).href), context);
    return next(specifier, context);
  },
});

const { sqlite, env } = await import(d1Module);
const { drizzle } = await import("drizzle-orm/d1");
const { default: WebSocket } = await import("ws");
const load = (path) => import(new URL(path, projectRoot).href);
const schema = await load("db/schema.ts");
const { startWsServer } = await load("server/ws/index.ts");
const { resetStoreLive } = await load("server/ws/store-live.ts");
const session = await load("app/api/v1/auth/session/route.ts");
const chat = await load("app/api/v1/store/chat/route.ts");
const adminChat = await load("app/api/v1/admin/store-chat/[userId]/route.ts");

const ORIGIN = "http://127.0.0.1:8787";
const created = [];

async function call(handler, path, { expect = 200, method = "GET", body, cookie, params } = {}) {
  const response = await handler(new Request(`${ORIGIN}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), { params: Promise.resolve(params ?? {}) });
  const payload = await response.json();
  assert.equal(response.status, expect, `${method} ${path} → ${response.status}: ${JSON.stringify(payload)}`);
  return payload;
}

async function user(name, signedIn = true) {
  const response = await session.POST(new Request(`${ORIGIN}/api/v1/auth/session`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify({ platform: "web", wantToken: false }),
  }));
  const payload = await response.json();
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const userId = payload.data.userId;
  created.push(userId);
  if (signedIn) {
    sqlite.prepare("INSERT INTO users (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name").run(userId, name);
    sqlite.prepare("INSERT OR IGNORE INTO auth_accounts (provider, subject, user_id, display_name) VALUES ('google', ?, ?, 'Test')").run(`live-test-${userId}`, userId);
  }
  return { userId, cookie, token: cookie.split("=")[1] };
}

function connect(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const inbox = [];
  const waiters = [];
  const flush = () => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      const at = inbox.findIndex(w.match);
      if (at < 0) continue;
      const [msg] = inbox.splice(at, 1);
      waiters.splice(i, 1);
      clearTimeout(w.timer);
      w.resolve(msg);
    }
  };
  ws.on("message", (raw) => { inbox.push(JSON.parse(String(raw))); flush(); });
  return {
    inbox,
    opened: new Promise((resolve, reject) => { ws.once("open", resolve); ws.once("error", reject); }),
    send: (msg) => ws.send(JSON.stringify(msg)),
    next: (match, label, ms = 3000) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Kutilgan xabar kelmadi: ${label}`)), ms);
      waiters.push({ match, resolve, timer });
      flush();
    }),
    close: () => ws.close(),
  };
}
const quiet = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const changed = (m) => m.type === "st:changed";

const db = drizzle(env.DB, { schema });
const port = 20000 + Math.floor(Math.random() * 20000);
const wss = startWsServer(db, port);
const sockets = [];
async function watch(who) {
  const c = connect(port);
  sockets.push(c);
  await c.opened;
  c.send({ type: "st:watch", token: who.token });
  return c;
}

try {
  const guest = await user("", false);
  const buyer = await user("Xaridor");
  const other = await user("Boshqa");
  const operator = await user("Operator");
  sqlite.prepare("INSERT INTO shop_members (shop_id, user_id, role) VALUES ('main', ?, 'operator')").run(operator.userId);

  const g = await watch(guest);
  assert.equal((await g.next((m) => m.type === "st:denied", "mehmon rad etiladi")).type, "st:denied");

  const b = await watch(buyer);
  assert.equal((await b.next((m) => m.type === "st:ready", "xaridor")).staff, false);
  const s = await watch(operator);
  assert.equal((await s.next((m) => m.type === "st:ready", "xodim")).staff, true);
  console.log("PASS: Kuzatish: mehmonga yopiq, xaridor va xodim ajratiladi.");

  // Xaridor yozdi → xodimga belgi (kimning yozishmasi), matnsiz.
  await call(chat.POST, "/api/v1/store/chat", { method: "POST", cookie: buyer.cookie, body: { body: "Salom, bu kitob bormi?" }, expect: 201 });
  const staffPing = await s.next((m) => changed(m) && m.userIds.includes(buyer.userId), "xodimga yangi xabar");
  assert.ok(!JSON.stringify(staffPing).includes("Salom"), "Belgida matn yo'q");
  await b.next((m) => changed(m), "xaridorning o'ziga ham (boshqa qurilmalari uchun)");

  // Xaridor xabarini tahrirladi va o'chirdi → xodimga har safar belgi.
  const oneMessage = await load("app/api/v1/store/chat/messages/[id]/route.ts");
  const { id: sentId } = sqlite.prepare("SELECT max(id) AS id FROM store_messages WHERE user_id = ?").get(buyer.userId);
  await quiet(400);
  s.inbox.length = 0;
  for (const [method, body] of [["PATCH", { body: "Tahrirlandi" }], ["DELETE", undefined]]) {
    await call(oneMessage[method], `/api/v1/store/chat/messages/${sentId}`, { method, cookie: buyer.cookie, body, params: { id: String(sentId) } });
    await s.next((m) => changed(m) && m.userIds.includes(buyer.userId), `xodimga ${method}`);
  }

  // Boshqa xaridor yozdi → xodim biladi, birinchi xaridor — yo'q.
  await call(chat.POST, "/api/v1/store/chat", { method: "POST", cookie: other.cookie, body: { body: "Men ham so'rayman" }, expect: 201 });
  await s.next((m) => changed(m) && m.userIds.includes(other.userId), "xodimga ikkinchi xaridor");
  await quiet(400);
  assert.ok(!b.inbox.some((m) => changed(m) && m.userIds.includes(other.userId)), "Begona yozishma haqida xaridor bilmaydi");
  console.log("PASS: Yangi xabar: xodimga darhol, xaridorga faqat o'zinikiga; belgida matn yo'q.");

  // Xodim ochdi (o'qildi belgisi) → xaridorga belgi; javob yozdi → yana belgi.
  b.inbox.length = 0;
  await call(adminChat.GET, `/api/v1/admin/store-chat/${buyer.userId}`, { cookie: operator.cookie, params: { userId: buyer.userId } });
  await b.next((m) => changed(m) && m.userIds[0] === buyer.userId, "o'qildi belgisi");
  await call(adminChat.POST, `/api/v1/admin/store-chat/${buyer.userId}`, { method: "POST", cookie: operator.cookie, params: { userId: buyer.userId }, body: { body: "Ha, bor!" }, expect: 201 });
  await b.next((m) => changed(m), "xodim javobi");
  console.log("PASS: O'qildi belgisi va xodim javobi xaridorga jonli yetib boradi.");

  // Xodim chiqarildi → endi boshqalarning yozishmasi haqida belgi olmaydi.
  sqlite.prepare("DELETE FROM shop_members WHERE user_id = ?").run(operator.userId);
  s.inbox.length = 0;
  await call(chat.POST, "/api/v1/store/chat", { method: "POST", cookie: other.cookie, body: { body: "Yana savol" }, expect: 201 });
  await quiet(500);
  assert.ok(!s.inbox.some((m) => changed(m) && m.userIds.includes(other.userId)), "Chiqarilgan xodimga begona belgi ketmaydi");
  console.log("PASS: Chiqarilgan xodim boshqalarning yozishmasi haqida belgi olmaydi.");
} finally {
  for (const c of sockets) c.close();
  wss.close();
  resetStoreLive();
  if (created.length) {
    const ph = created.map(() => "?").join(",");
    for (const table of ["store_messages", "store_threads", "shop_members", "user_sessions", "auth_accounts"]) sqlite.prepare(`DELETE FROM ${table} WHERE user_id IN (${ph})`).run(...created);
    sqlite.prepare(`DELETE FROM users WHERE id IN (${ph})`).run(...created);
  }
  console.log(`Tozalandi: ${created.length} ta foydalanuvchi.`);
}

console.log("\nHAMMASI O'TDI: do'kon chati jonli yangilanishi (WebSocket).");
process.exit(0);
