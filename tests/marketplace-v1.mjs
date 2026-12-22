/**
 * Kitob bozori (ko'p do'konli) integratsion testlari: do'kon ochish va tasdiqlash, do'kon bo'yicha kitoblar,
 * huquqlar, savatni do'konlar bo'yicha rasmiylashtirish, do'kon chati, sharh taqsimoti va «Foydali» ovozi.
 * Ishga tushirish: `node tests/marketplace-v1.mjs`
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
const storeBooks = await load("app/api/v1/store/books/route.ts");
const shopsRoute = await load("app/api/v1/store/shops/route.ts");
const shopRoute = await load("app/api/v1/store/shops/[slug]/route.ts");
const shopAdmin = await load("app/api/v1/store/admin/shop/route.ts");
const adminShops = await load("app/api/v1/admin/shops/route.ts");
const adminShop = await load("app/api/v1/admin/shops/[id]/route.ts");
const me = await load("app/api/v1/store/me/route.ts");
const cart = await load("app/api/v1/store/cart/route.ts");
const orders = await load("app/api/v1/store/orders/route.ts");
const adminOrders = await load("app/api/v1/admin/orders/route.ts");
const adminOrder = await load("app/api/v1/admin/orders/[id]/route.ts");
const chat = await load("app/api/v1/store/chat/route.ts");
const inbox = await load("app/api/v1/store/inbox/route.ts");
const adminInbox = await load("app/api/v1/store/admin/inbox/route.ts");
const adminChat = await load("app/api/v1/admin/store-chat/[userId]/route.ts");
const settings = await load("app/api/v1/store/admin/settings/route.ts");
const publicSettings = await load("app/api/v1/store/settings/route.ts");
const staff = await load("app/api/v1/store/admin/staff/route.ts");
const reviews = await load("app/api/v1/books/[id]/reviews/route.ts");
const banners = await load("app/api/v1/store/banners/route.ts");
const myBanners = await load("app/api/v1/store/admin/banners/route.ts");
const myBanner = await load("app/api/v1/store/admin/banners/[id]/route.ts");
const bannerImage = await load("app/api/v1/store/admin/banners/[id]/image/route.ts");
const bannerFile = await load("app/media/banners/[file]/route.ts");
const vote = await load("app/api/v1/store/reviews/[id]/vote/route.ts");

const ORIGIN = "http://127.0.0.1:8787";
const createdUsers = [];
const createdBooks = [];
const createdShops = [];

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

async function client(name) {
  const response = await session.POST(
    new Request(`${ORIGIN}/api/v1/auth/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ platform: "web", wantToken: false }),
    }),
  );
  const payload = await response.json();
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const userId = payload.data.userId;
  createdUsers.push(userId);
  if (name) {
    sqlite.prepare("INSERT INTO users (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name").run(userId, name);
    sqlite.prepare("INSERT OR IGNORE INTO auth_accounts (provider, subject, user_id, display_name) VALUES ('google', ?, ?, ?)").run(`mkt-${userId}`, userId, name);
  }
  return {
    userId,
    cookie,
    call: (handler, path, options = {}) => call(handler, path, { ...options, headers: { Cookie: cookie, Origin: ORIGIN, ...options.headers } }),
  };
}

const orderId = () => `BI-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
const suffix = crypto.randomUUID().slice(0, 6);
const slugA = `kitobxona-${suffix}`;
const slugB = `nashr-${suffix}`;
const buyerInfo = { name: "Xaridor", phone: "+821012345678", address: "Seoul, Gangnam-gu 12-3" };

try {
  const admin = await client("Bir Ilm admini");
  const sellerA = await client("Sotuvchi A");
  const sellerB = await client("Sotuvchi B");
  const buyer = await client("Xaridor");
  const guest = await client();
  sqlite.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(admin.userId);

  // --- Do'kon ochish: faqat ro'yxatdan o'tgan; ariza vitrinada ko'rinmaydi -------------
  await guest.call(shopsRoute.POST, "/api/v1/store/shops", { method: "POST", body: { name: "Mehmon do'koni", slug: `mehmon-${suffix}` }, expect: 401 });
  const shopA = (await sellerA.call(shopsRoute.POST, "/api/v1/store/shops", { method: "POST", body: { name: "Kitobxona", slug: slugA, tagline: "Badiiy kitoblar" }, expect: 201 })).data;
  createdShops.push(shopA.id);
  assert.equal(shopA.status, "pending");
  assert.equal(shopA.role, "owner");
  await sellerB.call(shopsRoute.POST, "/api/v1/store/shops", { method: "POST", body: { name: "Takror", slug: slugA }, expect: 400 });
  await sellerB.call(shopsRoute.POST, "/api/v1/store/shops", { method: "POST", body: { name: "Yomon", slug: "Yomon Manzil!" }, expect: 422 });
  const shopB = (await sellerB.call(shopsRoute.POST, "/api/v1/store/shops", { method: "POST", body: { name: "Nashr uyi", slug: slugB }, expect: 201 })).data;
  createdShops.push(shopB.id);
  let list = (await guest.call(shopsRoute.GET, "/api/v1/store/shops")).data.items;
  assert.ok(list.some((s) => s.id === "main"), "Asosiy do'kon ro'yxatda");
  assert.ok(!list.some((s) => s.id === shopA.id), "Ariza vitrinada ko'rinmaydi");
  await guest.call(shopRoute.GET, `/api/v1/store/shops/${slugA}`, { params: { slug: slugA }, expect: 404 });
  assert.equal((await sellerA.call(shopRoute.GET, `/api/v1/store/shops/${slugA}`, { params: { slug: slugA } })).data.status, "pending", "Egasi o'z arizasini ko'radi");
  const mine = (await sellerA.call(me.GET, "/api/v1/store/me")).data;
  assert.equal(mine.shopId, shopA.id);
  assert.equal(mine.role, "owner");
  assert.deepEqual(mine.shops.map((s) => s.id), [shopA.id]);
  console.log("PASS: Do'kon ochish: egasi bo'ladi, slug yagona, ariza tasdiqlanmaguncha vitrinada yo'q.");

  // --- Kitoblar: har do'kon o'ziga; boshqa do'konga qo'sha olmaydi ------------------------
  const bookA = (await sellerA.call(booksRoute.POST, `/api/v1/books?shop=${shopA.id}`, { method: "POST", body: { kind: "store", title: "A kitobi", author: "Muallif", price: 20000, category: "Badiiy" }, expect: 201 })).data;
  const bookB = (await sellerB.call(booksRoute.POST, `/api/v1/books?shop=${shopB.id}`, { method: "POST", body: { kind: "store", title: "B kitobi", author: "Muallif", price: 30000, category: "Tarix" }, expect: 201 })).data;
  createdBooks.push(bookA.id, bookB.id);
  assert.equal(bookA.shopId, shopA.id);
  await sellerB.call(booksRoute.POST, `/api/v1/books?shop=${shopA.id}`, { method: "POST", body: { kind: "store", title: "Begona", author: "X", price: 1000 }, expect: 403 });
  await sellerB.call(booksRoute.POST, "/api/v1/books", { method: "POST", body: { kind: "store", title: "Asosiyga", author: "X", price: 1000 }, expect: 403 });
  const ownList = (await sellerA.call(booksRoute.GET, `/api/v1/books?kind=store&shop=${shopA.id}`)).data.items;
  assert.deepEqual(ownList.map((b) => b.id), [bookA.id], "Do'kon boshqaruvida faqat o'z kitoblari");
  assert.ok(!(await guest.call(storeBooks.GET, "/api/v1/store/books")).data.items.some((b) => b.id === bookA.id), "Tasdiqlanmagan do'kon kitobi sotuvda emas");
  await buyer.call(cart.PUT, "/api/v1/store/cart", { method: "PUT", body: { items: [{ bookId: bookA.id, qty: 1 }] }, expect: 422 });
  console.log("PASS: Kitoblar do'konga bog'langan; begona do'konga qo'shib bo'lmaydi; ariza kitoblari sotilmaydi.");

  // --- Bir Ilm admini tasdiqlaydi ----------------------------------------------------------
  await sellerA.call(adminShops.GET, "/api/v1/admin/shops", { expect: 403 });
  await sellerA.call(adminShop.PATCH, `/api/v1/admin/shops/${shopA.id}`, { method: "PATCH", params: { id: shopA.id }, body: { status: "active" }, expect: 403 });
  assert.ok((await admin.call(adminShops.GET, "/api/v1/admin/shops")).data.items.some((s) => s.id === shopA.id && s.status === "pending"));
  for (const id of [shopA.id, shopB.id]) await admin.call(adminShop.PATCH, `/api/v1/admin/shops/${id}`, { method: "PATCH", params: { id }, body: { status: "active" } });
  await admin.call(adminShop.PATCH, "/api/v1/admin/shops/main", { method: "PATCH", params: { id: "main" }, body: { status: "suspended" }, expect: 400 });
  list = (await guest.call(shopsRoute.GET, "/api/v1/store/shops")).data.items;
  const cardA = list.find((s) => s.id === shopA.id);
  assert.equal(cardA.books, 1);
  const vitrina = (await guest.call(storeBooks.GET, "/api/v1/store/books")).data.items;
  const a = vitrina.find((b) => b.id === bookA.id);
  assert.equal(a.shopName, "Kitobxona");
  assert.equal(a.shopSlug, slugA);
  assert.deepEqual((await guest.call(storeBooks.GET, `/api/v1/store/books?shop=${shopB.id}`)).data.items.map((b) => b.id), [bookB.id], "Do'kon vitrinasi");
  const patched = (await sellerA.call(shopAdmin.PATCH, `/api/v1/store/admin/shop?shop=${shopA.id}`, { method: "PATCH", body: { tagline: "Yangi shior" } })).data;
  assert.equal(patched.tagline, "Yangi shior");
  await sellerB.call(shopAdmin.PATCH, `/api/v1/store/admin/shop?shop=${shopA.id}`, { method: "PATCH", body: { name: "O'g'irlik" }, expect: 403 });
  console.log("PASS: Admin tasdiqlaydi; vitrinada do'kon nomi bilan; do'konni faqat o'z xodimi tahrirlaydi.");

  // --- Sozlamalar va xodimlar do'kon bo'yicha alohida ---------------------------------------
  const base = { bankName: "KB", accountNumber: "123-45", accountHolder: "A", paymentNote: "", deliveryFee: 3000, freeDeliveryFrom: 0, deliveryDays: "2–3", pickupEnabled: false, pickupAddress: "", workStart: "00:00", workEnd: "00:00", autoReply: false, autoReplyText: "" };
  await sellerA.call(settings.PUT, `/api/v1/store/admin/settings?shop=${shopA.id}`, { method: "PUT", body: base });
  await sellerA.call(settings.PUT, `/api/v1/store/admin/settings?shop=${shopB.id}`, { method: "PUT", body: base, expect: 403 });
  assert.equal((await guest.call(publicSettings.GET, `/api/v1/store/settings?shop=${shopA.id}`)).data.deliveryFee, 3000);
  assert.equal((await guest.call(publicSettings.GET, `/api/v1/store/settings?shop=${shopB.id}`)).data.deliveryFee, 0);
  await sellerA.call(staff.PUT, `/api/v1/store/admin/staff?shop=${shopA.id}`, { method: "PUT", body: { userId: sellerB.userId, role: "operator" } });
  const staffB = (await sellerB.call(me.GET, `/api/v1/store/me?shop=${shopA.id}`)).data;
  assert.equal(staffB.role, "operator");
  assert.equal(staffB.can.books, false);
  assert.equal(staffB.shops.length, 2);
  console.log("PASS: Sozlamalar, yetkazish narxi va xodimlar har do'konda alohida.");

  // --- Savat ikki do'kondan: har do'kon alohida buyurtma -----------------------------------
  await buyer.call(cart.PUT, "/api/v1/store/cart", { method: "PUT", body: { items: [{ bookId: bookA.id, qty: 2 }, { bookId: bookB.id, qty: 1 }] } });
  await buyer.call(orders.POST, "/api/v1/store/orders", { method: "POST", body: { id: orderId(), ...buyerInfo }, expect: 422 });
  const orderA = (await buyer.call(orders.POST, "/api/v1/store/orders", { method: "POST", body: { id: orderId(), ...buyerInfo, shopId: shopA.id }, expect: 201 })).data;
  assert.equal(orderA.shopId, shopA.id);
  assert.equal(orderA.shopName, "Kitobxona");
  assert.equal(orderA.total, 2 * 20000 + 3000, "Yetkazish narxi do'kon sozlamasidan");
  assert.deepEqual(orderA.lines.map((l) => l.bookId), [bookA.id]);
  assert.deepEqual((await buyer.call(cart.GET, "/api/v1/store/cart")).data.items, [{ bookId: bookB.id, qty: 1 }], "Boshqa do'kon kitobi savatda qoladi");
  const orderB = (await buyer.call(orders.POST, "/api/v1/store/orders", { method: "POST", body: { id: orderId(), ...buyerInfo }, expect: 201 })).data;
  assert.equal(orderB.shopId, shopB.id, "Savatda bitta do'kon qolsa — shu do'kon");
  assert.equal(orderB.total, 30000);

  // Do'kon xodimi faqat o'z do'koni buyurtmalarini ko'radi va boshqaradi.
  const listA = (await sellerA.call(adminOrders.GET, `/api/v1/admin/orders?shop=${shopA.id}`)).data.items;
  assert.deepEqual(listA.map((o) => o.id), [orderA.id]);
  await sellerA.call(adminOrders.GET, `/api/v1/admin/orders?shop=${shopB.id}`, { expect: 403 });
  await sellerA.call(adminOrder.PATCH, `/api/v1/admin/orders/${orderB.id}?shop=${shopA.id}`, { method: "PATCH", params: { id: orderB.id }, body: { status: "confirmed" }, expect: 404 });
  const confirmed = (await sellerB.call(adminOrder.PATCH, `/api/v1/admin/orders/${orderB.id}?shop=${shopB.id}`, { method: "PATCH", params: { id: orderB.id }, body: { status: "confirmed" } })).data;
  assert.equal(confirmed.status, "confirmed");
  assert.ok(!(await admin.call(adminOrders.GET, "/api/v1/admin/orders?shop=main")).data.items.some((o) => o.id === orderA.id || o.id === orderB.id), "Asosiy do'kon boshqalarnikini ko'rmaydi");
  console.log("PASS: Savat do'konlar bo'yicha rasmiylashtiriladi; buyurtmani faqat o'sha do'kon xodimi boshqaradi.");

  // --- Chat: har do'kon bilan alohida yozishma ------------------------------------------------
  await buyer.call(chat.POST, "/api/v1/store/chat", { method: "POST", body: { body: "A kitobi qachon keladi?", bookId: bookA.id }, expect: 201 });
  await buyer.call(chat.POST, "/api/v1/store/chat", { method: "POST", body: { body: "B do'koniga savol", shopId: shopB.id }, expect: 201 });
  const box = (await buyer.call(inbox.GET, "/api/v1/store/inbox")).data.items;
  const generals = box.filter((i) => i.kind === "general");
  assert.ok(generals.some((i) => i.shopId === shopA.id && i.preview.includes("A kitobi")), "Kitob haqidagi savol kitob do'koniga");
  assert.ok(generals.some((i) => i.shopId === shopB.id));
  assert.ok(generals.some((i) => i.key === "general" && i.shopId === "main"), "Asosiy do'kon yozishmasi doim bor");
  const inboxA = (await sellerA.call(adminInbox.GET, `/api/v1/store/admin/inbox?shop=${shopA.id}&filter=open`)).data.items;
  assert.ok(inboxA.some((c) => c.kind === "general" && c.userId === buyer.userId));
  assert.ok(inboxA.some((c) => c.orderId === orderA.id));
  assert.ok(!inboxA.some((c) => c.orderId === orderB.id), "Boshqa do'kon buyurtma yozishmasi ko'rinmaydi");
  const threadA = (await sellerA.call(adminChat.GET, `/api/v1/admin/store-chat/${buyer.userId}?shop=${shopA.id}`, { params: { userId: buyer.userId } })).data;
  assert.ok(threadA.messages.every((m) => !m.body.includes("B do'koniga")), "Yozishmalar do'konlar orasida aralashmaydi");
  await sellerA.call(adminChat.POST, `/api/v1/admin/store-chat/${buyer.userId}?shop=${shopA.id}`, { method: "POST", params: { userId: buyer.userId }, body: { body: "Ertaga keladi" }, expect: 201 });
  const chatA = (await buyer.call(chat.GET, `/api/v1/store/chat?shop=${shopA.id}`)).data.messages;
  assert.ok(chatA.some((m) => m.body === "Ertaga keladi"));
  assert.ok(!(await buyer.call(chat.GET, `/api/v1/store/chat?shop=${shopB.id}`)).data.messages.some((m) => m.body === "Ertaga keladi"));
  console.log("PASS: Chat: har do'kon bilan alohida yozishma; xodim faqat o'z do'koni yozishmalarini ko'radi.");

  // --- Sharhlar: taqsimot va «Foydali» ovozi ---------------------------------------------------
  const ownReview = (await sellerA.call(reviews.PUT, `/api/v1/books/${bookA.id}/reviews`, { method: "PUT", params: { id: bookA.id }, body: { rating: 4, body: "Yaxshi" } })).data;
  const after = (await buyer.call(reviews.PUT, `/api/v1/books/${bookA.id}/reviews`, { method: "PUT", params: { id: bookA.id }, body: { rating: 5, body: "Ajoyib" } })).data;
  assert.deepEqual(after.distribution, [0, 0, 0, 1, 1]);
  assert.equal(after.average, 4.5);
  const reviewIdA = ownReview.items.find((r) => r.mine).id;
  await guest.call(vote.PUT, `/api/v1/store/reviews/${reviewIdA}/vote`, { method: "PUT", params: { id: String(reviewIdA) }, body: { helpful: true }, expect: 401 });
  await sellerA.call(vote.PUT, `/api/v1/store/reviews/${reviewIdA}/vote`, { method: "PUT", params: { id: String(reviewIdA) }, body: { helpful: true }, expect: 400 });
  let voted = (await buyer.call(vote.PUT, `/api/v1/store/reviews/${reviewIdA}/vote`, { method: "PUT", params: { id: String(reviewIdA) }, body: { helpful: true } })).data;
  voted = (await buyer.call(vote.PUT, `/api/v1/store/reviews/${reviewIdA}/vote`, { method: "PUT", params: { id: String(reviewIdA) }, body: { helpful: true } })).data;
  let target = voted.items.find((r) => r.id === reviewIdA);
  assert.equal(target.helpful, 1, "Takroriy ovoz bitta");
  assert.equal(target.voted, true);
  assert.equal((await guest.call(reviews.GET, `/api/v1/books/${bookA.id}/reviews`, { params: { id: bookA.id } })).data.items.find((r) => r.id === reviewIdA).voted, false);
  voted = (await buyer.call(vote.PUT, `/api/v1/store/reviews/${reviewIdA}/vote`, { method: "PUT", params: { id: String(reviewIdA) }, body: { helpful: false } })).data;
  target = voted.items.find((r) => r.id === reviewIdA);
  assert.equal(target.helpful, 0);
  console.log("PASS: Sharhlar: baho taqsimoti, «Foydali» ovozi (bitta, o'zinikiga emas, qaytarib olinadi).");

  // --- Market bannerlari -------------------------------------------------------------------------
  const bannerBody = { title: "Kuzgi tanlov", text: "Yangi kitoblar", layout: "books", bookIds: [bookA.id], active: true };
  const bannersA = `/api/v1/store/admin/banners?shop=${shopA.id}`;
  await sellerB.call(myBanners.POST, bannersA, { method: "POST", body: bannerBody, expect: 403 });
  await guest.call(myBanners.GET, bannersA, { expect: 403 });
  await sellerA.call(myBanners.POST, bannersA, { method: "POST", body: { ...bannerBody, bookIds: [bookB.id] }, expect: 422 });
  const bannerA = (await sellerA.call(myBanners.POST, bannersA, { method: "POST", body: bannerBody, expect: 201 })).data;
  const bannerPath = `/api/v1/store/admin/banners/${bannerA.id}`;
  await sellerB.call(myBanner.DELETE, `${bannerPath}?shop=${shopB.id}`, { method: "DELETE", params: { id: String(bannerA.id) }, expect: 404 });
  const upload = (bytes) => bannerImage.POST(
    new Request(`${ORIGIN}${bannerPath}/image?shop=${shopA.id}`, { method: "POST", headers: { Cookie: sellerA.cookie, Origin: ORIGIN, "Content-Type": "image/png" }, body: bytes }),
    { params: Promise.resolve({ id: String(bannerA.id) }) },
  );
  assert.equal((await upload(new Uint8Array([1, 2, 3, 4]))).status, 400, "Rasm bo'lmagan fayl rad etiladi");
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);
  const uploaded = await upload(png);
  assert.equal(uploaded.status, 201);
  const publicBanners = async () => (await guest.call(banners.GET, "/api/v1/store/banners")).data.items.filter((b) => b.shopId === shopA.id);
  const [shown] = await publicBanners();
  assert.equal(shown.shopName, "Kitobxona");
  assert.deepEqual(shown.bookIds, [bookA.id]);
  const file = shown.imageUrl.split("/").pop();
  const served = () => bannerFile.GET(new Request(`${ORIGIN}${shown.imageUrl}`), { params: Promise.resolve({ file }) });
  assert.equal((await served()).status, 200);
  await sellerA.call(myBanner.PUT, `${bannerPath}?shop=${shopA.id}`, { method: "PUT", params: { id: String(bannerA.id) }, body: { ...bannerBody, active: false } });
  assert.equal((await publicBanners()).length, 0, "O'chirib qo'yilgan banner ko'rinmaydi");
  await sellerA.call(myBanner.PUT, `${bannerPath}?shop=${shopA.id}`, { method: "PUT", params: { id: String(bannerA.id) }, body: bannerBody });
  await admin.call(adminShop.PATCH, `/api/v1/admin/shops/${shopA.id}`, { method: "PATCH", params: { id: shopA.id }, body: { status: "suspended" } });
  assert.equal((await publicBanners()).length, 0, "To'xtatilgan do'kon banneri ko'rinmaydi");
  await admin.call(adminShop.PATCH, `/api/v1/admin/shops/${shopA.id}`, { method: "PATCH", params: { id: shopA.id }, body: { status: "active" } });
  for (let i = 0; i < 4; i += 1) await sellerA.call(myBanners.POST, bannersA, { method: "POST", body: bannerBody, expect: 201 });
  await sellerA.call(myBanners.POST, bannersA, { method: "POST", body: bannerBody, expect: 400 });
  await sellerA.call(myBanner.DELETE, `${bannerPath}?shop=${shopA.id}`, { method: "DELETE", params: { id: String(bannerA.id) } });
  assert.equal((await served()).status, 404, "Banner o'chirilsa rasmi ham o'chadi");
  console.log("PASS: Bannerlar: faqat o'z do'koni va kitoblari, rasm tekshiruvi, ko'rinish va chegara.");

  // --- To'xtatilgan do'kon vitrinadan tushadi --------------------------------------------------
  await admin.call(adminShop.PATCH, `/api/v1/admin/shops/${shopB.id}`, { method: "PATCH", params: { id: shopB.id }, body: { status: "suspended" } });
  assert.ok(!(await guest.call(storeBooks.GET, "/api/v1/store/books")).data.items.some((b) => b.id === bookB.id));
  await buyer.call(chat.POST, "/api/v1/store/chat", { method: "POST", body: { body: "Salom", shopId: shopB.id }, expect: 404 });
  console.log("PASS: To'xtatilgan do'kon kitoblari sotuvdan tushadi, unga yangi yozishma ochilmaydi.");

  console.log("\nHAMMASI O'TDI: Kitob bozori.");
} finally {
  const unique = [...new Set(createdUsers)];
  if (unique.length) {
    const ph = unique.map(() => "?").join(",");
    for (const table of ["store_messages", "store_threads", "store_orders", "store_cart_items", "book_reviews", "shop_members", "auth_accounts"]) {
      sqlite.prepare(`DELETE FROM ${table} WHERE user_id IN (${ph})`).run(...unique);
    }
  }
  for (const id of createdBooks) sqlite.prepare("DELETE FROM books WHERE id = ?").run(id);
  for (const id of createdShops) {
    sqlite.prepare("DELETE FROM store_messages WHERE shop_id = ?").run(id);
    sqlite.prepare("DELETE FROM store_quick_replies WHERE shop_id = ?").run(id);
    sqlite.prepare("DELETE FROM shops WHERE id = ?").run(id);
  }
  if (unique.length) sqlite.prepare(`DELETE FROM users WHERE id IN (${unique.map(() => "?").join(",")})`).run(...unique);
  console.log(`Tozalandi: ${unique.length} ta foydalanuvchi, ${createdShops.length} ta do'kon, ${createdBooks.length} ta kitob.`);
}
