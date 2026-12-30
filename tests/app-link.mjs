/** Ulashilgan havolalar: qisqa kod va ilova qabul qiladigan yo'llar. `node --experimental-strip-types tests/app-link.mjs` */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith(".") && !/\.\w+$/.test(specifier) ? `${specifier}.ts` : specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}${specifier === "@/shared/contract" ? "/index" : ""}.ts`, import.meta.url).href : specifier, context) });
const { parseAppLink, appLinkPath, talkPath } = await import("../lib/app-link.ts");
const { shortPostId, shortPostRange } = await import("../shared/contract/community.ts");

const ID = "d14a93f7-1a1a-4cd1-af4e-a8f2944fe82c";
assert.equal(shortPostId(ID), "d14a93f71a");
assert.equal(shortPostId("eski-id"), "eski-id");
const [from, to] = shortPostRange("d14a93f71a");
assert.ok(ID >= from && ID < to, "kod o'z postini qamrab oladi");
for (const id of ["d14a93f7-1bff-4cd1-af4e-a8f2944fe82c", "d14a93f7-19ff-4cd1-af4e-a8f2944fe82c"]) assert.ok(!(id >= from && id < to), id);
assert.equal(shortPostRange(ID), null);
assert.equal(shortPostRange("d14a93f7%_"), null);

const parse = (url) => parseAppLink(url, "birilm.uz");
assert.deepEqual(parse("https://birilm.uz/p/d14a93f71a"), { kind: "post", id: "d14a93f71a" });
assert.deepEqual(parse(`http://birilm.uz/p/${ID}?utm=1`), { kind: "post", id: ID });
assert.deepEqual(parse("https://birilm.uz/q/0123456789abcdef"), { kind: "quiz", id: "qz_0123456789abcdef" });
assert.deepEqual(parse("https://birilm.uz/s/0123456789abcdef?utm=1"), { kind: "talk", id: "live_0123456789abcdef" });
assert.equal(talkPath("live_0123456789abcdef"), "/s/0123456789abcdef");
assert.equal(appLinkPath({ kind: "talk", id: "live_0123456789abcdef" }), "/?suhbat=live_0123456789abcdef");
assert.deepEqual(parse("https://birilm.uz/biz/?utm=1"), { kind: "about" });
assert.equal(appLinkPath({ kind: "about" }), "/?sahifa=biz");
for (const url of ["https://birilm.uz/bizlar", "https://birilm.uz/s/qisqa", "https://birilm.uz/s/", "https://begona.example/p/d14a93f71a", "uz.birilm.app://auth?code=1", "https://birilm.uz/", "https://birilm.uz/p/..%2Fadmin", "yaroqsiz"]) assert.equal(parse(url), null, url);
assert.equal(appLinkPath({ kind: "post", id: "d14a93f71a" }), "/?post=d14a93f71a");

// Android ilova `/p/`, `/q/` va `/s/` ni qabul qiladi, server esa ilova identifikatorini tasdiqlaydi.
const manifest = readFileSync(new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8");
for (const part of ['android:autoVerify="true"', 'android:host="birilm.uz"', 'android:pathPrefix="/p/"', 'android:pathPrefix="/q/"', 'android:pathPrefix="/s/"', 'android:path="/biz"']) assert.ok(manifest.includes(part), part);
const { GET } = await import("../app/.well-known/assetlinks.json/route.ts");
const [statement] = await GET().json();
assert.equal(statement.target.package_name, "uz.birilm.app");
for (const print of statement.target.sha256_cert_fingerprints) assert.match(print, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);

console.log("PASS: ulashilgan havolalar (qisqa kod, ilovada ochilish).");
