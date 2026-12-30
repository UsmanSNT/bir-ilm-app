/**
 * Suhbatga taklif va kirish talabi: `/s/<kod>` sahifasi, WebSocket'da mehmonga `login_required` javobi.
 * Ishga tushirish: `node tests/live-invite-v1.mjs`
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
    // Faqat loyihaning .ts fayllaridagi nisbiy importlar (node_modules ichidagi CJS paketlarga tegilmaydi).
    if (specifier.startsWith(".") && /\.tsx?$/.test(context.parentURL ?? "")) return next(withExtension(new URL(specifier, context.parentURL).href), context);
    return next(specifier, context);
  },
});

const { sqlite, env } = await import(d1Module);
const { drizzle } = await import("drizzle-orm/d1");
const { default: WebSocket } = await import("ws");
const load = (path) => import(new URL(path, projectRoot).href);
process.env.PUBLIC_URL = "https://birilm.uz";
const invite = await load("app/s/[id]/route.ts");
const session = await load("app/api/v1/auth/session/route.ts");
const { startWsServer } = await load("server/ws/index.ts");
const schema = await load("db/schema.ts");

const HOST = "sinov_taklif_moderator";
const IDS = { live: "live_00000000aaaaaaaa", planned: "live_00000000bbbbbbbb", team: "live_00000000cccccccc" };
const created = [HOST];
const at = "2030-01-02T10:00:00.000Z";
const open = async (id) => invite.GET(new Request(`https://birilm.uz/s/${id.replace("live_", "")}`), { params: Promise.resolve({ id: id.replace("live_", "") }) });

let wss;
try {
  sqlite.prepare("INSERT INTO users (id, name, role) VALUES (?, 'Boshlovchi', 'moderator')").run(HOST);
  const add = sqlite.prepare("INSERT INTO live_sessions (id, book_title, title, status, scheduled_at, moderator_id, audience) VALUES (?, ?, 'Muhokama', ?, ?, ?, ?)");
  add.run(IDS.live, "Sinov <kitobi>", "live", at, HOST, "public");
  add.run(IDS.planned, "Rejadagi", "planned", at, HOST, "public");
  add.run(IDS.team, "Yopiq majlis", "live", at, HOST, "team");

  const live = await open(IDS.live);
  const html = await live.text();
  assert.equal(live.status, 200);
  assert.match(html, /Suhbat hozir ketyapti/);
  assert.ok(html.includes(`/?suhbat=${IDS.live}`));
  assert.ok(!html.includes("<kitobi>"), "kitob nomi HTML sifatida qo'yilmaydi");
  assert.match(await (await open(IDS.planned)).text(), /02\.01\.2030, soat 19:00 \(Koreya vaqti\)/);
  for (const id of [IDS.team, "live_00000000dddddddd", "live_../../x"]) {
    const response = await open(id);
    assert.equal(response.status, 302);
    // Yopiq va noma'lum suhbat bir xil javob oladi: borligi bilinmaydi, holatini ilova hisobga qarab aytadi.
    assert.equal(response.headers.get("location"), id.includes("..") ? "https://birilm.uz/" : `https://birilm.uz/?suhbat=${id}`);
    assert.ok(!(await response.text()).includes("Yopiq"));
  }
  console.log("PASS: taklif sahifasi: jonli, rejadagi; yopiq va noma'lum suhbat nomini oshkor qilmaydi.");

  const response = await session.POST(new Request("https://birilm.uz/api/v1/auth/session", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://birilm.uz" }, body: JSON.stringify({ platform: "web" }) }));
  const cookie = response.headers.get("set-cookie").split(";")[0];
  created.push((await response.json()).data.userId);
  const port = 20000 + Math.floor(Math.random() * 20000);
  wss = startWsServer(drizzle(env.DB, { schema }), port);
  const answer = await new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { Cookie: cookie } });
    const timer = setTimeout(() => reject(new Error("javob kelmadi")), 5000);
    socket.on("open", () => socket.send(JSON.stringify({ type: "join", sessionId: IDS.live })));
    socket.on("message", (raw) => { const message = JSON.parse(raw); if (message.type === "error") { clearTimeout(timer); socket.close(); resolve(message); } });
  });
  assert.equal(answer.code, "login_required");
  console.log("PASS: mehmon suhbatga kirsa, server kirish kerakligini aytadi.");
} finally {
  wss?.close();
  for (const id of Object.values(IDS)) sqlite.prepare("DELETE FROM live_sessions WHERE id = ?").run(id);
  for (const id of created) {
    sqlite.prepare("DELETE FROM user_sessions WHERE user_id = ?").run(id);
    sqlite.prepare("DELETE FROM users WHERE id = ?").run(id);
  }
}

console.log("\nHAMMASI O'TDI: suhbatga taklif.");
process.exit(0);
