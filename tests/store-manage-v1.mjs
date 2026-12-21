/**
 * Book Store boshqaruvi: Bir Ilm'dan alohida rollar, sozlamalar, profil/manzillar/javon,
 * ombor va chegirma, yetkazish narxi, chat (rekvizitlar, chek, biriktirish, avtojavob, o'qildi belgisi).
 * Route funksiyalari to'g'ridan-to'g'ri chaqiriladi (server shart emas).
 * Ishga tushirish: `node tests/store-manage-v1.mjs`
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
const booksRoute = await load("app/api/v1/books/route.ts");
const bookRoute = await load("app/api/v1/books/[id]/route.ts");
const storeBooks = await load("app/api/v1/store/books/route.ts");
const cart = await load("app/api/v1/store/cart/route.ts");
const orders = await load("app/api/v1/store/orders/route.ts");
const cancelRoute = await load("app/api/v1/store/orders/[id]/cancel/route.ts");
const meRoute = await load("app/api/v1/store/me/route.ts");
const publicSettings = await load("app/api/v1/store/settings/route.ts");
const profileRoute = await load("app/api/v1/store/profile/route.ts");
const addressesRoute = await load("app/api/v1/store/addresses/route.ts");
const addressRoute = await load("app/api/v1/store/addresses/[id]/route.ts");
const wishlistRoute = await load("app/api/v1/store/wishlist/route.ts");
const chat = await load("app/api/v1/store/chat/route.ts");
const chatImage = await load("app/api/v1/store/chat/image/route.ts");
const chatFile = await load("app/media/store-chat/[uid]/[file]/route.ts");
const adminOrder = await load("app/api/v1/admin/orders/[id]/route.ts");
const adminChat = await load("app/api/v1/admin/store-chat/[userId]/route.ts");
const settingsRoute = await load("app/api/v1/store/admin/settings/route.ts");
const quickRoute = await load("app/api/v1/store/admin/quick-replies/route.ts");
const quickOne = await load("app/api/v1/store/admin/quick-replies/[id]/route.ts");
const staffRoute = await load("app/api/v1/store/admin/staff/route.ts");
const staffOne = await load("app/api/v1/store/admin/staff/[userId]/route.ts");
const candidatesRoute = await load("app/api/v1/store/admin/staff/candidates/route.ts");
const inboxRoute = await load("app/api/v1/store/admin/inbox/route.ts");
const conversationRoute = await load("app/api/v1/store/admin/conversation/route.ts");
const requisitesRoute = await load("app/api/v1/store/admin/requisites/route.ts");
const receiptRoute = await load("app/api/v1/store/admin/receipts/[id]/route.ts");
const dashboardRoute = await load("app/api/v1/store/admin/dashboard/route.ts");
const attentionRoute = await load("app/api/v1/store/admin/attention/route.ts");

const ORIGIN = "http://127.0.0.1:8787";
const { mkdtemp, rm: removeDir } = await import("node:fs/promises");
const { tmpdir } = await import("node:os");
const pathMod = await import("node:path");
const mediaDir = await mkdtemp(pathMod.join(tmpdir(), "bir-ilm-manage-"));
process.env.BIR_ILM_MEDIA_DIR = mediaDir;
const createdUsers = [];
const createdBooks = [];

async function call(handler, path, { params, expect = 200, method = "GET", body, headers = {} } = {}) {
  const response = await handler(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    params ? { params: Promise.resolve(params) } : undefined,
  );
  const payload = await response.json();
  assert.equal(response.status, expect, `${method} ${path} → ${response.status}: ${JSON.stringify(payload)}`);
  return payload;
}

async function client() {
  const response = await session.POST(
    new Request(`${ORIGIN}/api/v1/auth/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ platform: "web", wantToken: false }),
    }),
  );
  const payload = await response.json();
  const cookie = response.headers.get("set-cookie").split(";")[0];
  createdUsers.push(payload.data.userId);
  return {
    userId: payload.data.userId,
    cookie,
    call: (handler, path, options = {}) => call(handler, path, { ...options, headers: { Cookie: cookie, Origin: ORIGIN, ...options.headers } }),
  };
}

const signIn = (userId, name = "Test") => {
  sqlite.prepare("INSERT INTO users (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name").run(userId, name);
  sqlite.prepare("INSERT OR IGNORE INTO auth_accounts (provider, subject, user_id, display_name) VALUES ('google', ?, ?, 'Test')").run(`store-test-${userId}`, userId);
};
const promote = (userId) => sqlite.prepare("INSERT INTO users (id, role) VALUES (?, 'admin') ON CONFLICT(id) DO UPDATE SET role = 'admin'").run(userId);
const orderId = () => `BI-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;


const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);
async function upload(who, route, path, params) {
  const res = await route.POST(new Request(`${ORIGIN}${path}`, { method: "POST", headers: { "Content-Type": "image/png", Cookie: who.cookie, Origin: ORIGIN }, body: png }), params ? { params: Promise.resolve(params) } : undefined);
  return { status: res.status, payload: await res.json() };
}
/** Hozirgi Seul vaqtidan `minutes` keyingi "HH:MM". */
const seoulPlus = (minutes) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(Date.now() + minutes * 60_000));

// Umumiy holat (do'kon sozlamalari, xodimlar, shablonlar, Bir Ilm donat) — oxirida tiklanadi.
const savedStaff = sqlite.prepare("SELECT user_id, role, added_by, created_at FROM shop_members WHERE shop_id = 'main'").all();
const savedSettings = sqlite.prepare("SELECT * FROM store_settings WHERE id = 'main'").get();
const savedQuick = sqlite.prepare("SELECT id FROM store_quick_replies").all().map((r) => r.id);
const donationBefore = JSON.stringify(sqlite.prepare("SELECT * FROM site_donation").all());
const SETTINGS = {
  bankName: "Test Bank", accountNumber: "1002-123-456789", accountHolder: "Bir Ilm Store", paymentNote: "Izohga buyurtma raqamini yozing",
  deliveryFee: 4000, freeDeliveryFrom: 50000, deliveryDays: "2–3 kun", pickupEnabled: true, pickupAddress: "Ansan, Wongok-dong 1",
  workStart: "09:00", workEnd: "09:00", autoReply: false, autoReplyText: "",
};

try {
  sqlite.prepare("DELETE FROM shop_members WHERE shop_id = 'main'").run();

  const biAdmin = await client();   // Bir Ilm admini (do'kon egasi bo'ladi — boshlang'ich sozlash)
  const biAdmin2 = await client();  // Bir Ilm admini, lekin do'konda roli yo'q
  const manager = await client();
  const operator = await client();
  const buyer = await client();
  const other = await client();
  const guest = await client();
  promote(biAdmin.userId);
  promote(biAdmin2.userId);
  signIn(biAdmin.userId, "Ega");
  signIn(manager.userId, "Menejer Ali");
  signIn(operator.userId, "Operator Vali");
  signIn(buyer.userId, "Xaridor");
  signIn(other.userId, "Boshqa");

  // --- Rollar: Bir Ilm'dan mustaqil; boshlang'ich egasi bir marta --------------
  assert.deepEqual((await buyer.call(meRoute.GET, "/api/v1/store/me")).data.role, null);
  const ownerMe = (await biAdmin.call(meRoute.GET, "/api/v1/store/me")).data;
  assert.equal(ownerMe.role, "owner", "Egasi yo'q do'konni Bir Ilm admini egallaydi");
  assert.deepEqual(ownerMe.can, { orders: true, chat: true, books: true, settings: true, staff: true });
  const other2 = (await biAdmin2.call(meRoute.GET, "/api/v1/store/me")).data;
  assert.equal(other2.role, null, "Egasi bor do'konda boshqa Bir Ilm admini avtomatik xodim emas");
  await biAdmin2.call(settingsRoute.GET, "/api/v1/store/admin/settings", { expect: 403 });
  await biAdmin2.call(booksRoute.GET, "/api/v1/books?kind=store", { expect: 403 });
  await biAdmin2.call(inboxRoute.GET, "/api/v1/store/admin/inbox", { expect: 403 });

  await manager.call(staffRoute.PUT, "/api/v1/store/admin/staff", { method: "PUT", body: { userId: manager.userId, role: "owner" }, expect: 403 });
  const cands = (await biAdmin.call(candidatesRoute.GET, "/api/v1/store/admin/staff/candidates?q=Menejer")).data.items;
  assert.ok(cands.some((c) => c.userId === manager.userId && c.role === null), "Ism bo'yicha topiladi");
  assert.ok(!(await biAdmin.call(candidatesRoute.GET, `/api/v1/store/admin/staff/candidates?q=${guest.userId}`)).data.items.length, "Mehmon (hisobsiz) xodim bo'lmaydi");
  await biAdmin.call(staffRoute.PUT, "/api/v1/store/admin/staff", { method: "PUT", body: { userId: manager.userId, role: "manager" } });
  const staff = (await biAdmin.call(staffRoute.PUT, "/api/v1/store/admin/staff", { method: "PUT", body: { userId: operator.userId, role: "operator" } })).data.items;
  assert.deepEqual(staff.map((s) => s.role).sort(), ["manager", "operator", "owner"]);
  await biAdmin.call(staffRoute.PUT, "/api/v1/store/admin/staff", { method: "PUT", body: { userId: biAdmin.userId, role: "manager" }, expect: 400 });
  await biAdmin.call(staffOne.DELETE, `/api/v1/store/admin/staff/${biAdmin.userId}`, { method: "DELETE", params: { userId: biAdmin.userId }, expect: 400 });
  assert.equal((await operator.call(meRoute.GET, "/api/v1/store/me")).data.can.settings, false);
  console.log("PASS: Do'kon rollari Bir Ilm rollaridan mustaqil; egasi xodim qo'shadi, oxirgi ega qoladi.");

  // --- Kitoblar: menejer do'kon kitobini boshqaradi, kutubxonani emas ----------
  await operator.call(booksRoute.POST, "/api/v1/books", { method: "POST", body: { kind: "store", title: "Operator kitobi", author: "A", price: 1000 }, expect: 403 });
  await manager.call(booksRoute.POST, "/api/v1/books", { method: "POST", body: { title: "Kutubxona", author: "A" }, expect: 403 });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const bookA = (await manager.call(booksRoute.POST, "/api/v1/books", { method: "POST", expect: 201, body: {
    kind: "store", title: "Chegirmali kitob", author: "Muallif", price: 20000, salePrice: 15000, saleUntil: today, stock: 3, tags: ["Yangi", "Sovg'a"], featured: true, category: "Badiiy adabiyot" } })).data;
  const bookB = (await manager.call(booksRoute.POST, "/api/v1/books", { method: "POST", expect: 201, body: {
    kind: "store", title: "Eski chegirma", author: "Muallif", price: 30000, salePrice: 10000, saleUntil: "2020-01-01", category: "Tarix" } })).data;
  createdBooks.push(bookA.id, bookB.id);
  assert.equal(bookA.stock, 3);
  assert.deepEqual(bookA.tags, ["Yangi", "Sovg'a"]);
  await biAdmin2.call(bookRoute.PATCH, `/api/v1/books/${bookA.id}`, { method: "PATCH", params: { id: bookA.id }, body: { price: 1 }, expect: 403 });
  const vitrina = (await guest.call(storeBooks.GET, "/api/v1/store/books")).data.items;
  const a = vitrina.find((b) => b.id === bookA.id);
  const b = vitrina.find((b) => b.id === bookB.id);
  assert.equal(a.salePrice, 15000, "Bugungi chegirma amalda");
  assert.equal(a.featured, true);
  assert.equal(b.salePrice, 0, "Muddati o'tgan chegirma ko'rinmaydi");
  console.log("PASS: Kitoblar: menejer do'kon kitobini qo'shadi; chegirma muddati, ombor, teglar.");

  // --- Sozlamalar: Bir Ilm donatidan alohida; xaridorga rekvizitsiz ------------
  await operator.call(settingsRoute.PUT, "/api/v1/store/admin/settings", { method: "PUT", body: SETTINGS, expect: 403 });
  await manager.call(settingsRoute.PUT, "/api/v1/store/admin/settings", { method: "PUT", body: { ...SETTINGS, workStart: "25:00" }, expect: 422 });
  const saved = (await manager.call(settingsRoute.PUT, "/api/v1/store/admin/settings", { method: "PUT", body: SETTINGS })).data;
  assert.equal(saved.accountNumber, SETTINGS.accountNumber);
  assert.equal(JSON.stringify(sqlite.prepare("SELECT * FROM site_donation").all()), donationBefore, "Bir Ilm donat rekvizitlari o'zgarmaydi");
  assert.equal((await operator.call(settingsRoute.GET, "/api/v1/store/admin/settings")).data.bankName, "Test Bank", "Operator rekvizitni ko'radi");
  const pub = (await guest.call(publicSettings.GET, "/api/v1/store/settings")).data;
  assert.equal(pub.deliveryFee, 4000);
  assert.equal(pub.open, true, "Boshlanish = tugash: kun bo'yi ochiq");
  assert.ok(!("accountNumber" in pub), "Rekvizit ochiq sozlamada yo'q");
  const quick = (await manager.call(quickRoute.POST, "/api/v1/store/admin/quick-replies", { method: "POST", body: { title: "Salom", body: "Assalomu alaykum!" }, expect: 201 })).data.items;
  const qr = quick.find((q) => q.title === "Salom");
  await operator.call(quickOne.DELETE, `/api/v1/store/admin/quick-replies/${qr.id}`, { method: "DELETE", params: { id: String(qr.id) }, expect: 403 });
  assert.ok((await operator.call(quickRoute.GET, "/api/v1/store/admin/quick-replies")).data.items.some((q) => q.id === qr.id));
  await manager.call(quickOne.PUT, `/api/v1/store/admin/quick-replies/${qr.id}`, { method: "PUT", params: { id: String(qr.id) }, body: { title: "Salom!", body: "Assalomu alaykum" } });
  assert.ok(!(await manager.call(quickOne.DELETE, `/api/v1/store/admin/quick-replies/${qr.id}`, { method: "DELETE", params: { id: String(qr.id) } })).data.items.some((q) => q.id === qr.id));
  console.log("PASS: Sozlamalar alohida; xaridorga faqat yetkazish/ish vaqti; tezkor javoblar.");

  // --- Profil, manzillar, javon ------------------------------------------
  await buyer.call(profileRoute.PUT, "/api/v1/store/profile", { method: "PUT", body: { name: "Xaridor", phone: "010-1234-5678", telegram: "", prefs: { notifyPromos: true } } });
  const profile = (await buyer.call(profileRoute.GET, "/api/v1/store/profile")).data;
  assert.equal(profile.prefs.notifyPromos, true);
  assert.equal(profile.address, "", "Manzil berilmasa bo'sh");
  let addrs = (await buyer.call(addressesRoute.POST, "/api/v1/store/addresses", { method: "POST", body: { label: "Uy", address: "Seoul, Gangnam-gu 12" }, expect: 201 })).data.items;
  assert.equal(addrs[0].isDefault, true, "Birinchi manzil asosiy");
  addrs = (await buyer.call(addressesRoute.POST, "/api/v1/store/addresses", { method: "POST", body: { label: "Ish", address: "Ansan, Danwon-gu 5", isDefault: true }, expect: 201 })).data.items;
  assert.deepEqual(addrs.map((x) => [x.label, x.isDefault]), [["Ish", true], ["Uy", false]]);
  assert.equal((await buyer.call(profileRoute.GET, "/api/v1/store/profile")).data.address, "Ansan, Danwon-gu 5", "Profil manzili = asosiy manzil");
  const work = addrs[0];
  await other.call(addressRoute.PATCH, `/api/v1/store/addresses/${work.id}`, { method: "PATCH", params: { id: String(work.id) }, body: { label: "X" }, expect: 404 });
  await buyer.call(addressesRoute.POST, "/api/v1/store/addresses", { method: "POST", body: { label: "Qisqa", address: "abc" }, expect: 422 });
  addrs = (await buyer.call(addressRoute.DELETE, `/api/v1/store/addresses/${work.id}`, { method: "DELETE", params: { id: String(work.id) } })).data.items;
  assert.deepEqual(addrs.map((x) => [x.label, x.isDefault]), [["Uy", true]], "Asosiy o'chsa — qolgani asosiy");

  let wish = (await guest.call(wishlistRoute.PUT, "/api/v1/store/wishlist", { method: "PUT", body: { bookId: bookA.id, saved: true } })).data.items;
  assert.equal(wish.length, 1, "Mehmon ham saqlaydi");
  wish = (await buyer.call(wishlistRoute.PUT, "/api/v1/store/wishlist", { method: "PUT", body: { bookId: bookA.id, saved: true, notify: true } })).data.items;
  assert.equal(wish[0].priceAtSave, 15000, "Saqlangandagi narx — chegirma narxi");
  assert.equal(wish[0].notify, true);
  wish = (await buyer.call(wishlistRoute.PUT, "/api/v1/store/wishlist", { method: "PUT", body: { bookId: bookA.id, saved: true } })).data.items;
  assert.equal(wish[0].notify, true, "Qayta saqlash eslatmani o'chirmaydi");
  await buyer.call(wishlistRoute.PUT, "/api/v1/store/wishlist", { method: "PUT", body: { bookId: "book_yoq", saved: true }, expect: 404 });
  assert.equal((await other.call(wishlistRoute.GET, "/api/v1/store/wishlist")).data.items.length, 0, "Javonlar aralashmaydi");
  console.log("PASS: Do'kon profili, bir nechta manzil (asosiy), «Javonim» — Bir Ilm profilidan alohida.");

  // --- Buyurtma: yetkazish narxi, olib ketish, ombor, bekor qilish ----------
  await buyer.call(cart.PUT, "/api/v1/store/cart", { method: "PUT", body: { items: [{ bookId: bookA.id, qty: 4 }] } });
  const base = { name: "Xaridor", phone: "+821012345678", telegram: "", note: "", payment: "chat" };
  const o0 = { ...base, id: orderId(), address: "Seoul, Gangnam-gu 12" };
  const short = await buyer.call(orders.POST, "/api/v1/store/orders", { method: "POST", body: o0, expect: 422 });
  assert.match(JSON.stringify(short), /3 ta qoldi/);
  await buyer.call(cart.PUT, "/api/v1/store/cart", { method: "PUT", body: { items: [{ bookId: bookA.id, qty: 2 }] } });
  await buyer.call(orders.POST, "/api/v1/store/orders", { method: "POST", body: { ...o0, address: "" }, expect: 422 });
  const o1 = (await buyer.call(orders.POST, "/api/v1/store/orders", { method: "POST", body: o0, expect: 201 })).data;
  assert.equal(o1.deliveryFee, 4000, "30 000 < 50 000: yetkazish pullik");
  assert.equal(o1.total, 2 * 15000 + 4000);
  assert.deepEqual(o1.lines.map((l) => l.price), [15000], "Chegirma narxi muzlatiladi");
  assert.equal(sqlite.prepare("SELECT stock FROM books WHERE id = ?").get(bookA.id).stock, 1, "Ombor kamayadi");

  await buyer.call(cart.PUT, "/api/v1/store/cart", { method: "PUT", body: { items: [{ bookId: bookB.id, qty: 2 }] } });
  const o2 = (await buyer.call(orders.POST, "/api/v1/store/orders", { method: "POST", body: { ...base, id: orderId(), delivery: "pickup" }, expect: 201 })).data;
  assert.equal(o2.delivery, "pickup");
  assert.equal(o2.deliveryFee, 0);
  assert.equal(o2.address, SETTINGS.pickupAddress);
  assert.equal(o2.total, 60000);

  await other.call(cancelRoute.POST, `/api/v1/store/orders/${o1.id}/cancel`, { method: "POST", params: { id: o1.id }, expect: 404 });
  const cancelled = (await buyer.call(cancelRoute.POST, `/api/v1/store/orders/${o1.id}/cancel`, { method: "POST", params: { id: o1.id } })).data;
  assert.equal(cancelled.status, "cancelled");
  assert.equal(sqlite.prepare("SELECT stock FROM books WHERE id = ?").get(bookA.id).stock, 3, "Bekor qilinsa omborga qaytadi");
  const lastStatus = (await operator.call(adminChat.GET, `/api/v1/admin/store-chat/${buyer.userId}?order=${o1.id}`, { params: { userId: buyer.userId } })).data.messages.at(-1);
  assert.equal(lastStatus.body, "Xaridor buyurtmani bekor qildi");
  const again = (await buyer.call(cancelRoute.POST, `/api/v1/store/orders/${o1.id}/cancel`, { method: "POST", params: { id: o1.id }, body: { reason: "Yana" } })).data;
  assert.equal(again.status, "cancelled", "Qayta bekor qilish xato bermaydi");
  assert.equal(sqlite.prepare("SELECT stock FROM books WHERE id = ?").get(bookA.id).stock, 3, "Ikki marta bekor qilinsa ham ombor bir marta qaytadi");

  await buyer.call(cart.PUT, "/api/v1/store/cart", { method: "PUT", body: { items: [{ bookId: bookA.id, qty: 1 }] } });
  const o3 = (await buyer.call(orders.POST, "/api/v1/store/orders", { method: "POST", body: { ...o0, id: orderId(), name: "Aziz Karimov" }, expect: 201 })).data;
  assert.equal(sqlite.prepare("SELECT stock FROM books WHERE id = ?").get(bookA.id).stock, 2);
  await buyer.call(cancelRoute.POST, `/api/v1/store/orders/${o3.id}/cancel`, { method: "POST", params: { id: o3.id }, body: { reason: "x".repeat(201) }, expect: 422 });
  const withReason = (await buyer.call(cancelRoute.POST, `/api/v1/store/orders/${o3.id}/cancel`, { method: "POST", params: { id: o3.id }, body: { reason: "  Boshqa kitob tanlayman " } })).data;
  assert.equal(withReason.status, "cancelled");
  assert.equal(sqlite.prepare("SELECT stock FROM books WHERE id = ?").get(bookA.id).stock, 3);
  const o3chat = (await operator.call(adminChat.GET, `/api/v1/admin/store-chat/${buyer.userId}?order=${o3.id}`, { params: { userId: buyer.userId } })).data;
  assert.equal(o3chat.messages.at(-1).body, "Xaridor buyurtmani bekor qildi\nSabab: Boshqa kitob tanlayman", "Sabab xodimga boradi");
  assert.equal(o3chat.thread.name, "Aziz Karimov", "Xodim yozishmasi buyurtmadagi ism bilan");
  assert.match(o3chat.messages[0].body, /^Yangi buyurtma: 1 ta kitob · ₩/);
  assert.match(o3chat.messages[0].body, /\nKimdan: Aziz Karimov\n/);
  assert.match(o3chat.messages[0].body, /1\. .+ — 1 ta × ₩15,000 = ₩15,000/);
  assert.match(o3chat.messages[0].body, /\nManzil: Seoul, Gangnam-gu 12/);
  await biAdmin.call(adminOrder.PATCH, `/api/v1/admin/orders/${o2.id}`, { method: "PATCH", params: { id: o2.id }, body: { status: "preparing" } });
  await buyer.call(cancelRoute.POST, `/api/v1/store/orders/${o2.id}/cancel`, { method: "POST", params: { id: o2.id }, expect: 400 });
  await biAdmin.call(adminOrder.PATCH, `/api/v1/admin/orders/${o2.id}`, { method: "PATCH", params: { id: o2.id }, body: { status: "new" } });
  console.log("PASS: Buyurtma: ombor tekshiruvi, yetkazish narxi, olib ketish, xaridor bekor qilsa omborga qaytadi.");

  // --- Chat: rekvizitlar, chek, tasdiqlash ---------------------------------
  await operator.call(requisitesRoute.POST, "/api/v1/store/admin/requisites", { method: "POST", body: { userId: other.userId, orderId: o2.id }, expect: 404 });
  const req = (await operator.call(requisitesRoute.POST, "/api/v1/store/admin/requisites", { method: "POST", body: { userId: buyer.userId, orderId: o2.id }, expect: 201 })).data;
  assert.equal(req.kind, "requisites");
  assert.deepEqual(req.requisites, { bank: "Test Bank", account: "1002-123-456789", holder: "Bir Ilm Store", amount: 60000, note: SETTINGS.paymentNote });
  assert.match(req.body, /₩60,000/);

  assert.equal((await upload(buyer, chatImage, "/api/v1/store/chat/image?receipt=1")).status, 400, "Chek faqat buyurtma yozishmasida");
  assert.equal((await upload(buyer, chatImage, `/api/v1/store/chat/image?order=${o1.id}&receipt=1`)).status, 400, "Bekor qilingan buyurtmaga chek yuborilmaydi");
  const rc = await upload(buyer, chatImage, `/api/v1/store/chat/image?order=${o2.id}&receipt=1`);
  assert.equal(rc.status, 201);
  assert.equal(rc.payload.data.kind, "receipt");
  assert.equal(rc.payload.data.receiptStatus, "pending");
  const [, , , uid, file] = rc.payload.data.imageUrl.split("/");
  const fetchImage = (who) => chatFile.GET(new Request(`${ORIGIN}${rc.payload.data.imageUrl}`, { headers: { Cookie: who.cookie } }), { params: Promise.resolve({ uid, file }) });
  assert.equal((await fetchImage(operator)).status, 200, "Operator chekni ko'radi");
  assert.equal((await fetchImage(biAdmin2)).status, 404, "Do'konda roli yo'q Bir Ilm admini ko'rmaydi");

  const myOrders = (await buyer.call(orders.GET, "/api/v1/store/orders")).data.items;
  assert.equal(myOrders.find((o) => o.id === o2.id).receiptPending, true);
  let box = (await operator.call(inboxRoute.GET, "/api/v1/store/admin/inbox?filter=payment")).data;
  assert.deepEqual(box.items.map((c) => c.key), [`order:${o2.id}`], "To'lov tekshiruvi filtri");
  assert.equal(box.items[0].name, "Xaridor", "Qutida buyurtmadagi ism-familya");
  assert.equal(box.items[0].orderTotal, 60000);
  const blocked = await buyer.call(cancelRoute.POST, `/api/v1/store/orders/${o2.id}/cancel`, { method: "POST", params: { id: o2.id }, expect: 400 });
  assert.match(JSON.stringify(blocked), /cheki yuborilgan/, "Chek tekshirilayotganda xaridor o'zi bekor qila olmaydi");
  assert.ok(box.counts.payment >= 1);
  const attention = (await operator.call(attentionRoute.GET, "/api/v1/store/admin/attention")).data;
  assert.ok(attention.receipts >= 1);
  await buyer.call(attentionRoute.GET, "/api/v1/store/admin/attention", { expect: 403 });

  const receiptId = rc.payload.data.id;
  await buyer.call(receiptRoute.POST, `/api/v1/store/admin/receipts/${receiptId}`, { method: "POST", params: { id: String(receiptId) }, body: { decision: "approve" }, expect: 403 });
  const approved = (await operator.call(receiptRoute.POST, `/api/v1/store/admin/receipts/${receiptId}`, { method: "POST", params: { id: String(receiptId) }, body: { decision: "approve" } })).data;
  assert.equal(approved.message.receiptStatus, "approved");
  assert.equal(approved.order.status, "confirmed", "Chek tasdiqlansa buyurtma «To'lov tasdiqlandi»");
  assert.equal(approved.order.receiptPending, false);
  await operator.call(receiptRoute.POST, `/api/v1/store/admin/receipts/${receiptId}`, { method: "POST", params: { id: String(receiptId) }, body: { decision: "reject" }, expect: 400 });
  const tail = (await buyer.call(chat.GET, `/api/v1/store/chat?order=${o2.id}`)).data.messages.slice(-3).map((m) => [m.kind, m.body]);
  assert.deepEqual(tail, [["receipt", ""], ["system", "To‘lov cheki tasdiqlandi"], ["status", "Holat: To‘lov tasdiqlandi"]]);

  const rc2 = await upload(buyer, chatImage, `/api/v1/store/chat/image?order=${o2.id}&receipt=1`);
  const rejected = (await operator.call(receiptRoute.POST, `/api/v1/store/admin/receipts/${rc2.payload.data.id}`, { method: "POST", params: { id: String(rc2.payload.data.id) }, body: { decision: "reject", reason: "summa mos emas" } })).data;
  assert.equal(rejected.message.receiptStatus, "rejected");
  assert.equal(rejected.order.status, "confirmed", "Rad etish holatni o'zgartirmaydi");
  assert.equal((await buyer.call(chat.GET, `/api/v1/store/chat?order=${o2.id}`)).data.messages.at(-1).body, "To‘lov cheki rad etildi: summa mos emas");
  console.log("PASS: Chat: rekvizit kartasi (do'kon sozlamasidan, summa bilan), chek → tekshiruv → tasdiq/rad.");

  // --- Biriktirish, hal qilingan, o'qildi belgisi, AI orqali ----------------
  const q = (await buyer.call(chat.POST, "/api/v1/store/chat", { method: "POST", body: { body: "Operator bilan gaplashsam bo'ladimi?", via: "ai" }, expect: 201 })).data;
  assert.equal(q.viaAi, true);
  box = (await operator.call(inboxRoute.GET, "/api/v1/store/admin/inbox?filter=new")).data;
  const gen = box.items.find((c) => c.key === `general:${buyer.userId}`);
  assert.ok(gen && gen.fromAi && gen.unread === 1 && gen.assigneeId === null);
  assert.equal(gen.lastBy, "buyer");
  assert.equal(gen.waiting, true, "Xaridor yozgan, javob kutmoqda");
  assert.equal(gen.self, false);
  assert.equal((await buyer.call(chat.GET, "/api/v1/store/chat")).data.readId, 0, "Xodim hali o'qimagan");
  await operator.call(adminChat.GET, `/api/v1/admin/store-chat/${buyer.userId}`, { params: { userId: buyer.userId } });
  assert.equal((await buyer.call(chat.GET, "/api/v1/store/chat")).data.readId, q.id, "O'qildi belgisi");
  await operator.call(adminChat.POST, `/api/v1/admin/store-chat/${buyer.userId}`, { method: "POST", params: { userId: buyer.userId }, body: { body: "Albatta, yozing." }, expect: 201 });
  box = (await operator.call(inboxRoute.GET, "/api/v1/store/admin/inbox?filter=mine")).data;
  assert.ok(box.items.some((c) => c.key === `general:${buyer.userId}` && c.assigneeName === "Operator Vali"), "Javob bergan xodimga biriktiriladi");
  const answered = box.items.find((c) => c.key === `general:${buyer.userId}`);
  assert.equal(answered.lastBy, "staff");
  assert.equal(answered.waiting, false, "Javob berilgach kutmaydi");

  // Xodimning o'zi xaridor bo'lib yozsa: «siz» bo'limida, «yangi» va belgida emas.
  const before = (await operator.call(attentionRoute.GET, "/api/v1/store/admin/attention")).data.chats;
  await operator.call(chat.POST, "/api/v1/store/chat", { method: "POST", body: { body: "Men ham xaridorman" }, expect: 201 });
  const all = (await operator.call(inboxRoute.GET, "/api/v1/store/admin/inbox?filter=open")).data.items;
  const mine = all.find((c) => c.key === `general:${operator.userId}`);
  assert.ok(mine && mine.self === true && mine.waiting === true, "O'z yozishmasi «siz» deb belgilanadi");
  assert.ok(!(await operator.call(inboxRoute.GET, "/api/v1/store/admin/inbox?filter=new")).data.items.some((c) => c.self), "O'zi yozgani «yangi»da emas");
  assert.equal((await operator.call(attentionRoute.GET, "/api/v1/store/admin/attention")).data.chats, before, "O'zi yozgani belgiga qo'shilmaydi");
  assert.ok((await manager.call(attentionRoute.GET, "/api/v1/store/admin/attention")).data.chats >= before + 1, "Boshqa xodimga yangi");
  await manager.call(conversationRoute.PATCH, "/api/v1/store/admin/conversation", { method: "PATCH", body: { userId: buyer.userId, assigneeId: buyer.userId }, expect: 400 });
  await manager.call(conversationRoute.PATCH, "/api/v1/store/admin/conversation", { method: "PATCH", body: { userId: buyer.userId, assigneeId: manager.userId } });
  assert.ok(!(await operator.call(inboxRoute.GET, "/api/v1/store/admin/inbox?filter=mine")).data.items.some((c) => c.key === `general:${buyer.userId}`), "Boshqaga o'tkazildi");
  const done = (await manager.call(conversationRoute.PATCH, "/api/v1/store/admin/conversation", { method: "PATCH", body: { userId: buyer.userId, resolved: true } })).data;
  assert.equal(done.resolved, true);
  assert.ok((await manager.call(inboxRoute.GET, "/api/v1/store/admin/inbox?filter=resolved")).data.items.some((c) => c.key === `general:${buyer.userId}`));
  await buyer.call(chat.POST, "/api/v1/store/chat", { method: "POST", body: { body: "Yana bir savol" }, expect: 201 });
  assert.ok((await manager.call(inboxRoute.GET, "/api/v1/store/admin/inbox?filter=open")).data.items.some((c) => c.key === `general:${buyer.userId}`), "Xaridor yozsa qayta ochiladi");
  console.log("PASS: Quti: filtrlar, javob bergan xodimga biriktirish, o'tkazish, hal qilingan, o'qildi belgisi, AI'dan o'tgan savol.");

  // --- Avtojavob: ish vaqtidan tashqari, 6 soatda bir marta ------------------
  await manager.call(settingsRoute.PUT, "/api/v1/store/admin/settings", { method: "PUT", body: { ...SETTINGS, workStart: seoulPlus(60), workEnd: seoulPlus(120), autoReply: true, autoReplyText: "Ish vaqtimiz 09:00–21:00. Ertalab javob beramiz." } });
  assert.equal((await guest.call(publicSettings.GET, "/api/v1/store/settings")).data.open, false);
  await other.call(chat.POST, "/api/v1/store/chat", { method: "POST", body: { body: "Salom, ochiqmisiz?" }, expect: 201 });
  await other.call(chat.POST, "/api/v1/store/chat", { method: "POST", body: { body: "Yana" }, expect: 201 });
  const otherChat = (await other.call(chat.GET, "/api/v1/store/chat")).data.messages;
  assert.deepEqual(otherChat.map((m) => [m.sender, m.auto]), [["user", false], ["admin", true], ["user", false]], "Avtojavob bir marta");
  box = (await operator.call(inboxRoute.GET, "/api/v1/store/admin/inbox?filter=new")).data;
  const oc = box.items.find((c) => c.key === `general:${other.userId}`);
  assert.equal(oc.assigneeId, null, "Avtojavob yozishmani biriktirmaydi");
  assert.equal(oc.unread, 2);
  console.log("PASS: Avtojavob: ish vaqtidan tashqari, bir marta, hech kimga biriktirmaydi.");

  // --- Panel ----------------------------------------------------------------
  const dash = (await manager.call(dashboardRoute.GET, "/api/v1/store/admin/dashboard?period=week")).data;
  assert.equal(dash.period, "week");
  assert.ok(dash.newOrders >= 1 && dash.revenue >= 60000);
  assert.ok(dash.topBooks.some((t) => t.bookId === bookB.id && t.qty === 2));
  assert.ok(dash.unanswered >= 1);
  await buyer.call(dashboardRoute.GET, "/api/v1/store/admin/dashboard", { expect: 403 });
  await biAdmin.call(staffOne.DELETE, `/api/v1/store/admin/staff/${operator.userId}`, { method: "DELETE", params: { userId: operator.userId } });
  await operator.call(inboxRoute.GET, "/api/v1/store/admin/inbox", { expect: 403 });
  console.log("PASS: Panel: davr bo'yicha buyurtmalar, tushum, ko'p sotilganlar; chiqarilgan xodim kira olmaydi.");

  console.log("\nHAMMASI O'TDI: Book Store boshqaruvi.");
} finally {
  const unique = [...new Set(createdUsers)];
  if (unique.length) {
    const ph = unique.map(() => "?").join(",");
    for (const table of ["store_messages", "store_threads", "store_orders", "store_cart_items", "store_addresses", "store_wishlist", "store_profiles", "book_reviews", "auth_accounts"]) {
      sqlite.prepare(`DELETE FROM ${table} WHERE user_id IN (${ph})`).run(...unique);
    }
  }
  for (const id of createdBooks) sqlite.prepare("DELETE FROM books WHERE id = ?").run(id);
  if (unique.length) sqlite.prepare(`DELETE FROM users WHERE id IN (${unique.map(() => "?").join(",")})`).run(...unique);
  sqlite.prepare("DELETE FROM shop_members WHERE shop_id = 'main'").run();
  for (const row of savedStaff) sqlite.prepare("INSERT INTO shop_members (shop_id, user_id, role, added_by, created_at) VALUES ('main', ?, ?, ?, ?)").run(row.user_id, row.role, row.added_by, row.created_at);
  sqlite.prepare("DELETE FROM store_settings").run();
  if (savedSettings) {
    const cols = Object.keys(savedSettings);
    sqlite.prepare(`INSERT INTO store_settings (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run(...cols.map((c) => savedSettings[c]));
  }
  if (savedQuick.length) sqlite.prepare(`DELETE FROM store_quick_replies WHERE id NOT IN (${savedQuick.map(() => "?").join(",")})`).run(...savedQuick);
  else sqlite.prepare("DELETE FROM store_quick_replies").run();
  await removeDir(mediaDir, { recursive: true, force: true });
  console.log(`Tozalandi: ${unique.length} ta foydalanuvchi, ${createdBooks.length} ta kitob.`);
}
