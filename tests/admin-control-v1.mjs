/**
 * Boshqaruv paneli testlari: foydalanuvchi va do'kon holatlari, tashriflar, hujum aniqlash va xabar.
 * Ishga tushirish: `node tests/admin-control-v1.mjs`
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
const { tryGetDb } = await load("server/db/client.ts");
const { resolveIdentity } = await load("server/auth/identity.ts");
const { createSession } = await load("server/auth/sessions.ts");
const { setUserStatus, setUserRole, listUsers, usersSummary, getUserRole } = await load("server/services/roles.ts");
const { setShopStatus, listShops, getShop, createShop } = await load("server/services/shops.ts");
const { myShops, requireStore } = await load("server/services/store-staff.ts");
const { recordVisit, visitStats, parseUserAgent, referrerHost } = await load("server/services/visits.ts");
const { createDetector, sourceOf, RULES } = await load("server/services/attack-detector.ts");
const { recordSignal, securityOverview, resolveSecurityEvents } = await load("server/services/security.ts");
const { getFeed } = await load("server/services/social.ts");
const db = await tryGetDb();
assert.ok(db, "baza ulanishi");

const suffix = Math.random().toString(36).slice(2, 8);
const admin = `reader_ctl_admin_${suffix}`;
const user = `reader_ctl_user_${suffix}`;
const guest = `reader_ctl_guest_${suffix}`;
const addUser = sqlite.prepare("INSERT INTO users (id, name, role) VALUES (?, ?, ?)");
const addAccount = sqlite.prepare("INSERT INTO auth_accounts (user_id, provider, subject, email) VALUES (?, ?, ?, ?)");
addUser.run(admin, "Panel Admin", "admin");
addUser.run(user, "Panel Kitobxon", "user");
addUser.run(guest, "Panel Mehmon", "user");
addAccount.run(admin, "telegram", `9${Date.now()}`, null);
addAccount.run(user, "email", `u_${suffix}@example.com`, `u_${suffix}@example.com`);
const status = (id) => sqlite.prepare("SELECT status FROM users WHERE id=?").get(id).status;
const inKind = async (kind, id) => (await listUsers(db, "", kind)).some((u) => u.id === id);
const request = (token) => new Request("http://test.local/api", { headers: { cookie: `bir_reader=${token}` } });

// ── Foydalanuvchi bo'limlari ──
assert.ok(await inKind("active", user) && !(await inKind("guests", user)));
assert.ok(await inKind("guests", guest) && !(await inKind("active", guest)));
const before = await usersSummary(db);

const session = await createSession(db, user);
assert.equal((await resolveIdentity(request(session))).userId, user);

await assert.rejects(setUserStatus(db, user, guest, { status: "deleted", reason: "" }), /admin/i, "oddiy foydalanuvchi bloklay olmaydi");
await assert.rejects(setUserStatus(db, admin, admin, { status: "blocked", reason: "" }), /O'z hisobingizni/);
await assert.rejects(setUserStatus(db, admin, guest, { status: "blocked", reason: "" }), /Mehmonni/);

const blocked = await setUserStatus(db, admin, user, { status: "blocked", reason: "Spam" });
assert.equal(blocked.status, "blocked");
assert.equal(blocked.statusReason, "Spam");
assert.ok(await inKind("blocked", user) && !(await inKind("active", user)));
const during = await usersSummary(db);
assert.equal(during.blocked, before.blocked + 1);
assert.equal(during.active, before.active - 1);
assert.equal(sqlite.prepare("SELECT count(*) n FROM user_sessions WHERE user_id=?").get(user).n, 0, "sessiyalar bekor");
assert.notEqual((await resolveIdentity(request(session))).userId, user, "eski cookie ishlamaydi");
await assert.rejects(createSession(db, user), /bloklangan\. Sabab: Spam/);
await assert.rejects(setUserRole(db, admin, user, "moderator"), /faollashtiring/);

// Hisob ID si sessiyasiz ham token xeshidan kelib chiqadi (mehmonlikdan ro'yxatdan o'tgan qurilma) — u ham yopiladi.
const first = await resolveIdentity(request("ab".repeat(29) + suffix.padEnd(6, "0").replace(/[^a-f0-9]/g, "c")));
addUser.run(first.userId, "Tokenli", "user");
await setUserStatus(db, admin, first.userId, { status: "deleted", reason: "" });
const second = await resolveIdentity(request(first.token));
assert.notEqual(second.userId, first.userId);
assert.equal((await resolveIdentity(request(first.token))).userId, second.userId, "o'rnidagi mehmon barqaror");

await setUserStatus(db, admin, user, { status: "active", reason: "" });
assert.equal(status(user), "active");
assert.ok(await createSession(db, user));

// O'chirilgan hisob postlari yashiriladi, tiklansa qaytadi.
sqlite.prepare("INSERT INTO reading_posts (id, user_id, book, body) VALUES (?, ?, ?, ?)").run(`post_${suffix}`, user, "Kitob", "Sinov posti");
const feedHas = async () => (await getFeed(db, admin, { scope: "all", limit: 50 })).items.some((p) => p.id === `post_${suffix}`);
assert.ok(await feedHas());
await setUserStatus(db, admin, user, { status: "deleted", reason: "" });
assert.ok(!(await feedHas()));
await setUserStatus(db, admin, user, { status: "active", reason: "" });
assert.ok(await feedHas());

// Admin avval rolidan tushiriladi; bloklangan admin huquqi qolmaydi.
await setUserRole(db, admin, user, "admin");
await assert.rejects(setUserStatus(db, admin, user, { status: "blocked", reason: "" }), /avval admin rolini/);
sqlite.prepare("UPDATE users SET status='blocked' WHERE id=?").run(user);
assert.equal(await getUserRole(db, user), "user");
sqlite.prepare("UPDATE users SET status='active', role='user' WHERE id=?").run(user);

// ── Do'konlar ──
const shop = await createShop(db, user, { name: "Sinov do‘koni", slug: `sinov-${suffix}`, tagline: "", description: "", color: "#0d7a79" });
await setShopStatus(db, admin, shop.id, "active");
const visible = async () => (await listShops(db)).some((s) => s.id === shop.id);
assert.ok(await visible());
const rows = await setShopStatus(db, admin, shop.id, "suspended");
const row = rows.find((s) => s.id === shop.id);
assert.equal(row.ownerName, "Panel Kitobxon");
assert.ok(!(await visible()));
assert.ok((await myShops(db, user)).some((s) => s.id === shop.id), "bloklangan do'kon xodimiga ko'rinadi");
await setShopStatus(db, admin, shop.id, "deleted");
assert.ok(!(await myShops(db, user)).some((s) => s.id === shop.id));
await assert.rejects(getShop(db, `sinov-${suffix}`, user));
await assert.rejects(requireStore(db, shop.id, user, "orders"), /topilmadi/);
await setShopStatus(db, admin, shop.id, "active");
assert.ok(await visible());
await assert.rejects(setShopStatus(db, admin, "main", "deleted"), /Asosiy/);
await assert.rejects(setShopStatus(db, user, shop.id, "deleted"), /admin/i);

// ── Tashriflar ──
const PHONE = "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36";
assert.deepEqual(parseUserAgent(PHONE), { bot: false, device: "mobile", browser: "Chrome", os: "Android" });
assert.equal(parseUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)").bot, true);
assert.equal(parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1").os, "iOS");
assert.equal(referrerHost("https://www.google.com/search?q=maxfiy", "birilm.uz"), "google.com");
assert.equal(referrerHost("https://birilm.uz/x", "birilm.uz"), "");
assert.equal(referrerHost("yaroqsiz", "birilm.uz"), "");

sqlite.exec("DELETE FROM site_visits; DELETE FROM site_views;");
const ctx = { userId: guest, platform: "web", userAgent: PHONE, host: "birilm.uz" };
const visitorId = crypto.randomUUID();
const at = (iso) => new Date(iso);
const visit = (iso, section = "home", extra = {}, visitor = visitorId) => recordVisit(db, { visitorId: visitor, section, referrer: "" }, { ...ctx, ...extra }, at(iso));
// Koreya vaqti bo'yicha 2026-10-14: UTC 13-oktabr 15:00 dan.
await visit("2026-10-13T14:50:00Z"); // 13-okt 23:50
await visit("2026-10-14T01:00:00Z"); // 10:00
await visit("2026-10-14T01:10:00Z", "talks"); // o'sha tashrif davomi
await visit("2026-10-14T03:00:00Z", "store-home"); // o'sha qurilma, yangi tashrif
await visit("2026-10-14T03:05:00Z", "home", { userId: user }); // kirdi — o'sha tashrif
await visit("2026-10-14T03:06:00Z", "home", {}, crypto.randomUUID());
assert.equal(await visit("2026-10-14T03:06:00Z", "home", { userAgent: "curl/8" }), false);
const now = at("2026-10-14T03:10:00Z");
const today = await visitStats(db, "today", now);
assert.deepEqual(today.totals, { visits: 3, visitors: 2, views: 5, newVisitors: 1, signedIn: 1 });
assert.equal(today.previous.visits, 0, "kecha shu vaqtgacha hech kim kirmagan (23:50 hali bo'lmagan)");
assert.equal(today.activeNow, 2);
assert.equal(today.series.length, 24);
assert.equal(today.series[10].visits, 1);
assert.deepEqual([today.series[12].visits, today.series[12].visitors], [2, 2]);
const week = await visitStats(db, "week", now);
assert.equal(week.totals.visits, 4);
assert.deepEqual(week.series.slice(-2).map((p) => [p.key, p.visits]), [["2026-10-13", 1], ["2026-10-14", 3]]);
assert.equal(week.sections[0].key, "home");
assert.equal(week.recent.find((v) => v.views === 2 && v.name)?.name, "Panel Kitobxon");
assert.equal((await listUsers(db, user, "active"))[0].lastVisitAt, "2026-10-14T03:05:00.000Z");

// ── Hujum aniqlash ──
const base = { ip: "203.0.113.7", method: "GET", url: "/", status: 200, origin: null, host: "birilm.uz" };
const kinds = (detector, record, times = 1, t = 0) => {
  const out = [];
  for (let i = 0; i < times; i++) out.push(...detector.record({ ...base, ...record }, t + i));
  return out;
};
const login = { method: "POST", url: "/api/v1/auth/login", status: 401 };
assert.equal(kinds(createDetector(), login, RULES.brute_force.threshold - 1).length, 0);
const brute = kinds(createDetector(), login, RULES.brute_force.threshold);
assert.deepEqual(brute.map((s) => [s.kind, s.severity, s.hits]), [["brute_force", "high", 8]]);
{
  const d = createDetector();
  kinds(d, login, 7);
  assert.equal(kinds(d, login, 1, RULES.brute_force.windowMs + 10).length, 0, "oyna tugagach qaytadan sanaladi");
}
{
  const d = createDetector();
  const signals = [];
  for (let i = 0; i < RULES.login_wave.threshold; i++) signals.push(...d.record({ ...base, ...login, ip: `198.51.100.${i % 30}` }, i));
  assert.ok(signals.some((s) => s.kind === "login_wave" && s.severity === "critical"));
}
for (const url of ["/api/v1/books?q=1'%20OR%20'1'='1", "/api/v1/books?q=x%20UNION%20SELECT%20password%20FROM%20users", "/%2e%2e%2f%2e%2e%2fetc/passwd", "/%252e%252e%252fetc", "/?q=%3Cscript%3Ealert(1)%3C/script%3E"]) {
  assert.equal(kinds(createDetector(), { url })[0]?.kind, "injection", url);
}
const secret = kinds(createDetector(), { url: "/reset?token=MAXFIY123&next=../../etc" })[0];
assert.ok(secret && !secret.detail.includes("MAXFIY123"), "so'rov qatoridagi maxfiy qiymat yozilmaydi");
// Oddiy foydalanish signal bermasin.
for (const url of ["/", "/api/v1/store/books?q=select+a+book", "/api/v1/admin/users?q=O'tkan%20kunlar%20or%20Mehrobdan", "/_next/static/chunks/a..b.js", "/api/v1/books?q=union%20va%20ittifoq", "/api/v1/books?q=100%"]) {
  assert.deepEqual(kinds(createDetector(), { url }), [], url);
}
assert.deepEqual(kinds(createDetector(), { url: "/.env", status: 404 }, 3).map((s) => [s.kind, s.severity]), [["scan", "medium"]]);
assert.ok(kinds(createDetector(), { url: "/wp-login.php", status: 404 }, 60).some((s) => s.kind === "scan" && s.severity === "high"));
assert.ok(kinds(createDetector(), { url: "/api/v1/books" }, RULES.flood.threshold).some((s) => s.kind === "flood"));
assert.equal(kinds(createDetector(), { url: "/media/a.jpg" }, RULES.flood.threshold + 10).length, 0, "rasmlar hisoblanmaydi");
assert.ok(kinds(createDetector(), { url: "/api/v1/admin/users", status: 403 }, 5).some((s) => s.kind === "admin_probe"));
assert.ok(kinds(createDetector(), { method: "POST", url: "/api/v1/posts", status: 403, origin: "https://yovuz.example" }, 5).some((s) => s.kind === "csrf"));
assert.equal(kinds(createDetector(), { method: "POST", url: "/api/v1/posts", status: 403, origin: "https://birilm.uz" }, 9).length, 0);
assert.ok(kinds(createDetector(), { url: "/api/v1/books", status: 500 }, 20).some((s) => s.kind === "server_errors"));
assert.equal(sourceOf("2001:db8:1:2:aaaa::1"), sourceOf("2001:db8:1:2:bbbb::9"));
assert.equal(sourceOf("::ffff:203.0.113.7"), "203.0.113.7");

// ── Hodisa va xabar ──
sqlite.exec("DELETE FROM security_events");
// Bazada boshqa adminlar bo'lsa ham test faqat o'ziniki bilan sanaydi.
sqlite.prepare("UPDATE users SET role='user' WHERE role='admin' AND id<>?").run(admin);
process.env.TELEGRAM_BOT_TOKEN = "test-token";
delete process.env.RESEND_API_KEY;
const sentTexts = [];
let telegramOk = false;
globalThis.fetch = async (_url, init) => { sentTexts.push(JSON.parse(init.body).text); return Response.json({ ok: telegramOk }, { status: telegramOk ? 200 : 403 }); };
const silenced = console.error;
console.error = () => {};
const T = Date.parse("2026-10-14T03:00:00Z");
const signal = { kind: "brute_force", severity: "high", ip: "203.0.113.7", detail: "POST /api/v1/auth/login", hits: 8 };
const fire = async (s, t) => { const send = await recordSignal(db, s, t); return send ? send() : 0; };

assert.equal(await fire(signal, T), 0, "Telegram qabul qilmadi");
assert.equal((await securityOverview(db)).events[0].alertedAt, null, "yetmagan xabar yuborilgan deb yozilmaydi");
telegramOk = true;
assert.equal(await fire(signal, T + 1000), 1, "keyingi signalda qayta uriniladi");
assert.ok(sentTexts.at(-1).includes("Parol yoki kod tanlash") && sentTexts.at(-1).includes("203.0.113.7"));
assert.equal(await fire(signal, T + 2000), 0, "bir hodisa haqida bitta xabar");
let overview = await securityOverview(db);
assert.equal(overview.open, 1);
assert.equal(overview.events[0].hits, 24, "takrorlar bitta hodisaga qo'shiladi");
assert.deepEqual(overview.channels, { telegram: true, email: false });
assert.equal(await fire({ ...signal, kind: "scan", severity: "medium" }, T), 0, "o'rta daraja xabarsiz");
assert.equal(await fire({ ...signal, kind: "scan", severity: "high" }, T + 3000), 1, "daraja oshsa — xabar");
let sentCount = 0;
for (let i = 0; i < 20; i++) sentCount += await fire({ ...signal, ip: `192.0.2.${i}` }, T + 4000 + i);
assert.equal(sentCount, 8, "soatiga ko'pi bilan 10 ta xabar");
overview = await resolveSecurityEvents(db, admin, overview.events[0].id);
assert.equal(overview.open, 21);
assert.equal((await resolveSecurityEvents(db, admin)).open, 0);
await fire(signal, T + 5000);
assert.equal((await securityOverview(db)).open, 1, "ko'rib chiqilgandan keyingi hujum — yangi hodisa");
console.error = silenced;

console.log("✓ Boshqaruv paneli: holatlar, tashriflar, hujum aniqlash va xabarlar");
process.exit(0);
