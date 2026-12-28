/**
 * «Admin boshqaruvi» testlari: murojaatlar, market slaydlari, do'kon statistikasi va umumiy ko'rinish.
 * Ishga tushirish: `node tests/admin-center-v1.mjs`
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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


const mediaDir = mkdtempSync(join(tmpdir(), "bir-center-"));
process.env.BIR_ILM_MEDIA_DIR = mediaDir;

const load = (path) => import(new URL(path, projectRoot).href);
const { tryGetDb } = await load("server/db/client.ts");
const { createSession } = await load("server/auth/sessions.ts");
const { createBanner } = await load("server/services/shop-banners.ts");
const { listNotifications, markNotificationsRead } = await load("server/services/notifications.ts");
const { shopStats, adminOverview } = await load("server/services/store-stats.ts");
const appealsRoute = await load("app/api/v1/appeals/route.ts");
const adminAppeals = await load("app/api/v1/admin/appeals/route.ts");
const adminAppeal = await load("app/api/v1/admin/appeals/[id]/route.ts");
const overviewRoute = await load("app/api/v1/admin/overview/route.ts");
const anyShopStats = await load("app/api/v1/admin/shops/[id]/stats/route.ts");
const ownStats = await load("app/api/v1/store/admin/stats/route.ts");
const slides = await load("app/api/v1/admin/market/slides/route.ts");
const slide = await load("app/api/v1/admin/market/slides/[key]/route.ts");
const slideImage = await load("app/api/v1/admin/market/slides/[key]/image/route.ts");
const order = await load("app/api/v1/admin/market/order/route.ts");
const publicSlides = await load("app/api/v1/store/banners/route.ts");
const db = await tryGetDb();
assert.ok(db, "baza ulanishi");

const ORIGIN = "http://127.0.0.1:8787";
const suffix = Math.random().toString(36).slice(2, 8);
const id = (name) => `reader_ctr_${name}_${suffix}`;
const [admin, seller, buyer, guest] = ["admin", "seller", "buyer", "guest"].map(id);
const [shopA, shopB] = [`ctr-a-${suffix}`, `ctr-b-${suffix}`];
const [book1, book2, book3] = [1, 2, 3].map((n) => `ctr-book${n}-${suffix}`);

const run = (sql, ...args) => sqlite.prepare(sql).run(...args);
const tokens = {};
for (const [user, role] of [[admin, "admin"], [seller, "user"], [buyer, "user"], [guest, "user"]]) {
  run("INSERT INTO users (id, name, role) VALUES (?, ?, ?)", user, `Test ${user}`, role);
  if (user !== guest) run("INSERT INTO auth_accounts (user_id, provider, subject) VALUES (?, 'google', ?)", user, user);
  tokens[user] = await createSession(db, user);
}
for (const shop of [shopA, shopB]) run("INSERT INTO shops (id, slug, name, status, owner_id) VALUES (?, ?, ?, 'active', ?)", shop, shop, `Do'kon ${shop}`, seller);
run("INSERT INTO shop_members (shop_id, user_id, role) VALUES (?, ?, 'owner')", shopA, seller);
const addBook = (bookId, shop, price, stock) => run("INSERT INTO books (id, title, author, kind, shop_id, price, stock) VALUES (?, ?, 'Muallif', 'store', ?, ?, ?)", bookId, `Kitob ${bookId}`, shop, price, stock);
addBook(book1, shopA, 10000, 4);
addBook(book2, shopA, 20000, 0);
addBook(book3, shopB, 5000, null);

async function call(user, handler, path, { method = "GET", body, raw, params, expect = 200, type = "application/json" } = {}) {
  const response = await handler(
    new Request(`${ORIGIN}/api/v1${path}`, {
      method,
      headers: { Cookie: `bir_reader=${tokens[user]}`, Origin: ORIGIN, ...(body || raw ? { "Content-Type": type } : {}) },
      body: raw ?? (body ? JSON.stringify(body) : undefined),
    }),
    params ? { params: Promise.resolve(params) } : undefined,
  );
  const payload = await response.json();
  assert.equal(response.status, expect, `${method} ${path} → ${response.status}: ${JSON.stringify(payload)}`);
  return payload.data;
}

try {
  // --- Murojaatlar ---
  const complaint = { scope: "shop", shopId: shopA, kind: "complaint", body: "Buyurtma ikki haftadan beri kelmadi." };
  await call(guest, appealsRoute.POST, "/appeals", { method: "POST", body: complaint, expect: 401 });
  await call(buyer, appealsRoute.POST, "/appeals", { method: "POST", body: { ...complaint, shopId: null }, expect: 422 });
  await call(buyer, appealsRoute.POST, "/appeals", { method: "POST", body: { ...complaint, scope: "site" }, expect: 422 });
  await call(buyer, appealsRoute.POST, "/appeals", { method: "POST", body: { ...complaint, shopId: "yoq-dokon" }, expect: 404 });
  await call(buyer, appealsRoute.POST, "/appeals", { method: "POST", body: { ...complaint, body: "qisqa" }, expect: 422 });
  await call(buyer, appealsRoute.POST, "/appeals", { method: "POST", body: complaint, expect: 201 });
  await call(buyer, appealsRoute.POST, "/appeals", { method: "POST", body: { scope: "site", kind: "request", body: "Ilovaga tungi rejim qo'shing." }, expect: 201 });
  await call(seller, adminAppeals.GET, "/admin/appeals?scope=shop", { expect: 403 });
  const mine = async (scope, status = "new") => (await call(admin, adminAppeals.GET, `/admin/appeals?scope=${scope}&status=${status}`)).items.filter((a) => a.userId === buyer);
  const [onShop] = await mine("shop");
  assert.equal(onShop.shopId, shopA);
  assert.equal((await mine("site")).length, 1, "sayt murojaati do'konnikidan alohida");

  const patch = (user, body, expect = 200) => call(user, adminAppeal.PATCH, `/admin/appeals/${onShop.id}`, { method: "PATCH", params: { id: String(onShop.id) }, body, expect });
  await patch(seller, { status: "closed" }, 403);
  await patch(admin, { status: "closed", reply: "Do'kon bilan gaplashdik." });
  assert.equal((await mine("shop")).length, 0);
  assert.equal((await mine("shop", "closed"))[0].handledByName, `Test ${admin}`);
  const bell = async (appeals = true) => (await listNotifications(db, buyer, false, appeals)).items.filter((n) => n.type === "appeal");
  assert.equal((await bell(false)).length, 0, "eski mijozga noma'lum tur yuborilmaydi");
  const [note] = await bell();
  assert.equal(note.replyExcerpt, "Do'kon bilan gaplashdik.");
  await markNotificationsRead(db, seller, { ids: [note.id] });
  assert.equal((await bell()).length, 1, "boshqa odam o'qildi qila olmaydi");
  await markNotificationsRead(db, buyer, { ids: [note.id] });
  assert.equal((await bell()).length, 0);
  assert.equal((await call(buyer, appealsRoute.GET, "/appeals")).items.find((a) => a.id === onShop.id).reply, "Do'kon bilan gaplashdik.");
  assert.equal((await call(seller, appealsRoute.GET, "/appeals")).items.length, 0);
  await patch(admin, { status: "new" });
  assert.equal((await mine("shop")).length, 1, "qayta ochiladi");
  for (let i = 0; i < 3; i += 1) await call(buyer, appealsRoute.POST, "/appeals", { method: "POST", body: complaint, expect: 201 });
  await call(buyer, appealsRoute.POST, "/appeals", { method: "POST", body: complaint, expect: 429 });
  console.log("PASS: Murojaatlar: yuborish, huquq, javob, bildirishnoma va kunlik chegara.");

  // --- Statistika ---
  const now = new Date("2026-10-14T03:00:00.000Z");
  const ago = (days) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
  const addOrder = (key, shop, status, at, lines) => {
    const orderId = `CTR-${key}-${suffix}`;
    run("INSERT INTO store_orders (id, user_id, shop_id, name, phone, address, payment, status, total, created_at) VALUES (?, ?, ?, 'X', '1', 'A', 'chat', ?, ?, ?)", orderId, buyer, shop, status, lines.reduce((s, l) => s + l[1] * l[2], 3000), at);
    for (const [bookId, qty, price] of lines) run("INSERT INTO store_order_items (order_id, book_id, title, qty, price) VALUES (?, ?, ?, ?, ?)", orderId, bookId, `Kitob ${bookId}`, qty, price);
  };
  addOrder("1", shopA, "delivered", ago(1), [[book1, 2, 10000], [book2, 1, 20000]]);
  addOrder("2", shopA, "new", ago(2), [[book1, 1, 10000], [`ochgan-${suffix}`, 1, 7000]]);
  addOrder("3", shopA, "cancelled", ago(1), [[book1, 9, 10000]]);
  addOrder("4", shopA, "delivered", ago(10), [[book2, 1, 20000]]);
  addOrder("5", shopB, "delivered", ago(1), [[book3, 3, 5000]]);
  const ask = (user, bookId, sender = "user") => run("INSERT INTO store_messages (shop_id, user_id, sender, sender_id, kind, body, book_id, created_at) VALUES (?, ?, ?, ?, 'text', 'bormi?', ?, ?)", shopA, user, sender, user, bookId, ago(1));
  ask(buyer, book2); ask(buyer, book2); ask(admin, book2); ask(buyer, book1, "admin");
  run("INSERT INTO store_wishlist (user_id, book_id) VALUES (?, ?)", buyer, book2);

  const week = await shopStats(db, shopA, "week", now);
  assert.deepEqual(week.totals, { orders: 2, sold: 5, revenue: 63000, buyers: 1 }, "bekor qilingan va eski buyurtma sanalmaydi");
  assert.equal(week.previous.sold, 1);
  assert.deepEqual(week.catalog, { listed: 2, copies: 4, soldOut: 1, hidden: 0 });
  const stat = (stats, bookId) => stats.books.find((b) => b.bookId === bookId);
  assert.deepEqual([stat(week, book1).sold, stat(week, book1).stock, stat(week, book1).revenue, stat(week, book1).askers], [3, 4, 30000, 0]);
  assert.deepEqual([stat(week, book2).sold, stat(week, book2).stock, stat(week, book2).askers, stat(week, book2).questions, stat(week, book2).wishes], [1, 0, 2, 3, 1]);
  assert.equal(stat(week, `ochgan-${suffix}`).removed, true, "o'chirilgan kitob sotuvi yo'qolmaydi");
  assert.equal(week.books[0].bookId, book1);
  assert.equal(week.series.length, 7);
  assert.equal(week.series.at(-1).key, "2026-10-14");
  assert.equal(week.series.at(-2).sold, 3);
  const year = await shopStats(db, shopA, "year", now);
  assert.deepEqual([year.series.length, year.series.at(-1).key, year.series.at(-1).sold, year.series[0].key], [12, "2026-10", 6, "2025-11"]);
  const all = await shopStats(db, shopA, "all", now);
  assert.deepEqual([all.previous, all.series.length, all.totals.sold], [null, 1, 6]);

  await call(seller, ownStats.GET, `/store/admin/stats?shop=${shopA}&period=month`);
  await call(seller, ownStats.GET, `/store/admin/stats?shop=${shopB}`, { expect: 403 });
  await call(seller, anyShopStats.GET, `/admin/shops/${shopB}/stats`, { params: { id: shopB }, expect: 403 });
  await call(admin, anyShopStats.GET, `/admin/shops/${shopB}/stats`, { params: { id: shopB } });
  await call(admin, anyShopStats.GET, "/admin/shops/yoq/stats", { params: { id: "yoq" }, expect: 404 });
  await call(buyer, overviewRoute.GET, "/admin/overview", { expect: 403 });
  const overview = await adminOverview(db, "week", now);
  const row = (shop) => overview.shops.find((s) => s.id === shop);
  assert.deepEqual([row(shopA).revenue, row(shopA).appeals, row(shopB).sold, row(shopB).appeals], [63000, 4, 3, 0]);
  assert.ok(overview.counts.siteAppeals >= 1 && overview.counts.shopAppeals >= 4);
  console.log("PASS: Statistika: kitob bo'yicha sotuv, qoldiq, savollar, davrlar, huquq va do'konlar kesimi.");

  // --- Market slaydlari ---
  const banner = (await createBanner(db, shopA, { title: "A banneri", text: "", layout: "image", bookIds: [], active: true })).id;
  const shown = async () => (await call(guest, publicSlides.GET, "/store/banners")).items.map((s) => s.key);
  const edit = { title: "Market tanlovi", text: "", layout: "books", bookIds: [book1, book3], active: true, shopId: shopB };
  await call(seller, slides.GET, "/admin/market/slides", { expect: 403 });
  await call(seller, slides.POST, "/admin/market/slides", { method: "POST", body: edit, expect: 403 });
  await call(admin, slides.POST, "/admin/market/slides", { method: "POST", body: { ...edit, bookIds: ["yoq"] }, expect: 422 });
  await call(admin, slides.POST, "/admin/market/slides", { method: "POST", body: { ...edit, shopId: "yoq" }, expect: 422 });
  const { key, items } = await call(admin, slides.POST, "/admin/market/slides", { method: "POST", body: edit, expect: 201 });
  const preset = items.find((s) => s.source === "new");
  assert.deepEqual(items.filter((s) => ["new", "sale", "open"].includes(s.source)).length, 3, "tayyor slaydlar bazada");
  assert.ok(items.find((s) => s.key === key).bookIds.length === 2, "bitta slaydda har xil do'kon kitoblari");

  const at = (k, handler, method, body, expect = 200) => call(admin, handler, `/admin/market/slides/${k}`, { method, body, params: { key: k }, expect });
  const bKey = `b${banner}`;
  const rest = items.map((s) => s.key).filter((k) => k !== key && k !== bKey);
  await call(admin, order.PUT, "/admin/market/order", { method: "PUT", body: { keys: [key, bKey, ...rest] } });
  assert.deepEqual((await shown()).slice(0, 2), [key, bKey], "tartib xaridorga ham shunday chiqadi");
  await at(bKey, slide.PATCH, "PATCH", { visible: false });
  assert.ok(!(await shown()).includes(bKey), "yashirilgan do'kon banneri chiqmaydi");
  await at(bKey, slide.PUT, "PUT", { ...edit, bookIds: [book3] }, 422);
  const renamed = await at(bKey, slide.PUT, "PUT", { ...edit, title: "Yangi sarlavha", bookIds: [book1], shopId: null });
  assert.equal(renamed.items.find((s) => s.key === bKey).title, "Yangi sarlavha");
  await at(bKey, slide.PATCH, "PATCH", { visible: true });
  assert.ok((await shown()).includes(bKey));

  await at(preset.key, slide.DELETE, "DELETE", undefined, 400);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);
  const upload = (raw, expect) => call(admin, slideImage.POST, `/admin/market/slides/${preset.key}/image`, { method: "POST", raw, type: "image/png", params: { key: preset.key }, expect });
  await upload(new Uint8Array(32), 400);
  assert.match((await upload(png, 201)).items.find((s) => s.key === preset.key).imageUrl, /^\/media\/banners\/[a-z0-9]+\.png$/);
  assert.equal((await at(preset.key, slideImage.DELETE, "DELETE")).items.find((s) => s.key === preset.key).imageUrl, null, "asl rasmga qaytadi");
  run("UPDATE shops SET status = 'suspended' WHERE id = ?", shopB);
  assert.equal((await call(guest, publicSlides.GET, "/store/banners")).items.find((s) => s.key === key).shopSlug, null, "bloklangan do'konga havola berilmaydi");
  await at(key, slide.DELETE, "DELETE");
  await at(key, slide.DELETE, "DELETE", undefined, 404);
  await at("x1", slide.DELETE, "DELETE", undefined, 400);
  console.log("PASS: Market slaydlari: tartib, yashirish, rasm, matn, istalgan do'kon kitoblari va huquq.");
} finally {
  const like = `%${suffix}`;
  run("DELETE FROM store_orders WHERE id LIKE ?", like);
  run("DELETE FROM books WHERE id LIKE ?", like);
  run("DELETE FROM shops WHERE id LIKE ?", like);
  run("DELETE FROM users WHERE id LIKE ?", like);
  run("UPDATE market_slides SET position = NULL");
  run("UPDATE shop_banners SET position = NULL");
  rmSync(mediaDir, { recursive: true, force: true });
}
