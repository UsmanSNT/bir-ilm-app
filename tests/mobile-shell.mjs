/**
 * Ilova (Capacitor) webdan ortda qolmasin:
 *   1. `app/layout.tsx` dagi har bir CSS fayl `mobile/entry.css` da ham, o'sha tartibda turadi.
 *   2. Ilova boshqa origindan (`https://localhost`) so'raydi — har bir API yo'lida `OPTIONS` bor va
 *      CORS javobi yo'llarda ishlatiladigan barcha metodlarga ruxsat beradi.
 * Ishga tushirish: `node --experimental-strip-types tests/mobile-shell.mjs`
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

/** Ilovada ishlatilmaydigan, faqat webga tegishli fayllar. */
const WEB_ONLY = new Set(["install-app.css", "intro-splash.css"]);

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const files = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);

const web = files(read("app/layout.tsx"), /^import "\.\/(.+\.css)";/gm).filter((file) => !WEB_ONLY.has(file));
const mobile = files(read("mobile/entry.css"), /^@import "\.\.\/app\/(.+\.css)";/gm);

assert.ok(web.length > 0, "app/layout.tsx dan CSS ro'yxati o'qilmadi");
assert.deepEqual(mobile, web, "mobile/entry.css ro'yxati app/layout.tsx dan farq qiladi");

/** Ilova chaqirmaydigan yo'llar: brauzer ochadigan OAuth sahifalari va Telegram serveri yuboradigan webhook. */
const NOT_FROM_APP = /^app\/api\/(auth\/(google|telegram)|telegram\/webhook)\//;
const routes = readdirSync(new URL("../app/api", import.meta.url), { recursive: true })
  .map((file) => `app/api/${String(file).replaceAll("\\", "/")}`)
  .filter((file) => file.endsWith("/route.ts") && !NOT_FROM_APP.test(file));
assert.ok(routes.length > 0, "API yo'llari topilmadi");

const exported = /^export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE|OPTIONS)\b/gm;
const used = new Set();
for (const route of routes) {
  const methods = files(read(route), exported);
  assert.ok(methods.includes("OPTIONS"), `${route}: OPTIONS yo'q — ilovada so'rov bloklanadi`);
  for (const method of methods) used.add(method);
}

const { preflightResponse } = await import(new URL("../server/http/cors.ts", import.meta.url).href);
const preflight = preflightResponse({ origin: "https://localhost", selfOrigin: "https://birilm.uz" });
assert.equal(preflight.headers.get("access-control-allow-origin"), "https://localhost");
const allowed = preflight.headers.get("access-control-allow-methods").split(", ");
for (const method of used) assert.ok(allowed.includes(method), `CORS ${method} metodiga ruxsat bermaydi`);

const stranger = preflightResponse({ origin: "https://begona.example", selfOrigin: "https://birilm.uz" });
assert.equal(stranger.headers.get("access-control-allow-origin"), null, "begona saytga CORS ruxsati berildi");

console.log(`PASS: ilova uslublari webdagi bilan bir xil (${mobile.length} ta fayl); ${routes.length} ta API yo'li ilovadan ochiq.`);
