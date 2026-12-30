/**
 * Adminga buyurtma xabari (Telegram/email) testlari.
 * Ishga tushirish: `node tests/admin-alerts-v1.mjs`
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
const { tryGetDb } = await import(new URL("server/db/client.ts", projectRoot).href);
const { alertAdminsOfOrder, cancelAlertText, orderAlertText } = await import(new URL("server/services/admin-alerts.ts", projectRoot).href);
const db = await tryGetDb();
assert.ok(db, "baza ulanishi");

const order = {
  shopId: "main",
  shopName: "Bir Ilm do‘koni",
  id: "BI-TEST123456", name: "Sinov Xaridor", phone: "+821012345678", telegram: "sinov_user", address: "Seoul, Gangnam 12-3, 405",
  note: "", payment: "chat", delivery: "post", status: "new", total: 59000, createdAt: new Date().toISOString(),
  lines: [{ bookId: "b1", title: "Raqamli qala", qty: 2, price: 29500 }],
};

// Matn
const text = orderAlertText(order);
assert.ok(text.startsWith("🛒 Sinov Xaridor\n"), "Sarlavhada — xaridorning ismi, buyurtma raqami emas");
for (const part of ["№ BI-TEST123456", "Kimdan: Sinov Xaridor", "Telefon: +821012345678", "Telegram: @sinov_user", "1. Raqamli qala — 2 ta × ₩29,500 = ₩59,000", "Jami: ₩59,000", "Manzil: Seoul, Gangnam 12-3, 405"]) {
  assert.ok(text.includes(part), `Matnda bo'lsin: ${part}`);
}
const cancelText = cancelAlertText(order, "Fikrimni o‘zgartirdim");
assert.ok(cancelText.startsWith("❌ Sinov Xaridor buyurtmani bekor qildi") && cancelText.includes("Sabab: Fikrimni o‘zgartirdim") && cancelText.includes("BI-TEST123456"));

const suffix = Math.random().toString(36).slice(2, 8);
const adminId = `reader_alert_admin_${suffix}`;
const userId = `reader_alert_user_${suffix}`;
const operatorId = `reader_alert_operator_${suffix}`;
// Do'kon xodimlari jadvali vaqtincha bo'shatiladi (boshlang'ich holat), oxirida tiklanadi.
const savedStaff = sqlite.prepare("SELECT user_id, role, added_by, created_at FROM shop_members WHERE shop_id = 'main'").all();
const sent = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith("https://api.telegram.org/") || String(url).startsWith("https://api.resend.com/")) {
    sent.push({ url: String(url), body: JSON.parse(init.body) });
    return Response.json({ ok: true, result: {} });
  }
  return realFetch(url, init);
};
try {
  sqlite.prepare("DELETE FROM shop_members WHERE shop_id = 'main'").run();
  sqlite.prepare("INSERT INTO users (id, name, role) VALUES (?, 'Alert Admin', 'admin'), (?, 'Alert User', 'user'), (?, 'Alert Operator', 'user')").run(adminId, userId, operatorId);
  sqlite.prepare("INSERT INTO auth_accounts (provider, subject, user_id, email, display_name) VALUES ('telegram', '555000111', ?, NULL, 'op')").run(operatorId);
  sqlite.prepare("INSERT INTO auth_accounts (provider, subject, user_id, email, display_name) VALUES ('telegram', '123456789', ?, NULL, 'tg'), ('email', ?, ?, ?, 'em'), ('telegram', '987654321', ?, NULL, 'tg2')")
    .run(adminId, `alert-${suffix}@example.com`, adminId, `alert-${suffix}@example.com`, userId);

  // Kanal sozlanmagan: hech narsa ketmaydi
  delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM;
  assert.equal(await alertAdminsOfOrder(db, order), 0);
  assert.equal(sent.length, 0);

  // Telegram sozlangan: faqat adminning chatiga (oddiy foydalanuvchiga emas)
  process.env.TELEGRAM_BOT_TOKEN = "123:TEST";
  assert.equal(await alertAdminsOfOrder(db, order), 1);
  assert.equal(sent.length, 1);
  assert.equal(String(sent[0].body.chat_id), "123456789");
  assert.ok(sent[0].body.text.includes("BI-TEST123456"));
  assert.ok(!sent.some((s) => String(s.body.chat_id) === "987654321"), "Oddiy foydalanuvchiga xabar ketmaydi");

  // Email ham sozlangan: adminning emailiga
  process.env.RESEND_API_KEY = "re_test"; process.env.MAIL_FROM = "Bir Ilm <noreply@birilm.uz>";
  sent.length = 0;
  assert.equal(await alertAdminsOfOrder(db, order), 2);
  assert.ok(sent.some((s) => s.url.includes("resend") && s.body.to[0] === `alert-${suffix}@example.com` && s.body.subject.includes("BI-TEST123456")));
  console.log("PASS: Adminga buyurtma xabari: matn, kanal sozlanmasa jim, Telegram faqat adminga, email adminning manziliga.");

  // Do'konda xodim bor: xabar faqat do'kon xodimiga (Bir Ilm adminiga emas — rollar mustaqil).
  sqlite.prepare("INSERT INTO shop_members (shop_id, user_id, role) VALUES ('main', ?, 'operator')").run(operatorId);
  sent.length = 0;
  assert.equal(await alertAdminsOfOrder(db, order), 1);
  assert.deepEqual(sent.map((s) => String(s.body.chat_id)), ["555000111"], "Faqat do'kon operatoriga");
  const pickupText = orderAlertText({ ...order, delivery: "pickup", address: "Do'kon, Ansan" });
  assert.ok(pickupText.includes("Yetkazish: O‘zingiz olib ketasiz") && pickupText.includes("Olib ketish joyi: Do'kon, Ansan"));
  console.log("PASS: Do'kon xodimi bor bo'lsa — xabar faqat do'kon xodimlariga; olib ketish matnda ko'rinadi.");
  console.log("\nHAMMASI O'TDI: adminga xabar.");
} finally {
  globalThis.fetch = realFetch;
  delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM;
  sqlite.prepare("DELETE FROM shop_members WHERE shop_id = 'main'").run();
  for (const row of savedStaff) sqlite.prepare("INSERT INTO shop_members (shop_id, user_id, role, added_by, created_at) VALUES ('main', ?, ?, ?, ?)").run(row.user_id, row.role, row.added_by, row.created_at);
  sqlite.prepare("DELETE FROM auth_accounts WHERE user_id IN (?, ?, ?)").run(adminId, userId, operatorId);
  sqlite.prepare("DELETE FROM users WHERE id IN (?, ?, ?)").run(adminId, userId, operatorId);
}
