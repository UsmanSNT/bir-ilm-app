/**
 * Ulashilgan havolalar: `birilm.uz/p/<post>`, `birilm.uz/q/<viktorina>`, `birilm.uz/s/<suhbat>` va `birilm.uz/biz` («Biz haqimizda»).
 *
 * Saytda bu yo'llarni server ochadi (app/p, app/q, app/s); telefondagi ilova esa havolani o'zi qabul qilib,
 * shu yerdagi `parseAppLink` orqali kerakli bo'limni ochadi.
 */
import { detectPlatform } from "./api/config";

export type AppLink = { kind: "post" | "quiz" | "talk"; id: string } | { kind: "about" };

/** Ichki manzildagi parametr nomi: `/?post=…`. */
const QUERY = { post: "post", quiz: "viktorina", talk: "suhbat" } as const;

/** Suhbatga taklif havolasi: `live_` old qo'shimchasisiz qisqa kod. */
export const talkPath = (id: string) => `/s/${encodeURIComponent(id.replace(/^live_/, ""))}`;

/** «Biz haqimizda» havolasi va uning ichki manzili (`/?sahifa=biz`). */
export const ABOUT_PATH = "/biz";
const ABOUT_PAGE = "biz";

/** Ilova ochiq turganda kelgan havola: `detail` — `AppLink`. Tinglovchi — app/page.tsx. */
export const APP_LINK_EVENT = "bir-ilm:app-link";

const APP_ID = "uz.birilm.app";
const OFFERED_KEY = "birilm:app-offered";

/** Boshqa saytning yoki notanish yo'lning havolasi — `null`. */
export function parseAppLink(url: string, siteHost: string): AppLink | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(parsed.protocol) || parsed.host !== siteHost) return null;
  if (parsed.pathname.replace(/\/$/, "") === ABOUT_PATH) return { kind: "about" };
  const post = /^\/p\/([0-9a-f-]{10,36})\/?$/i.exec(parsed.pathname);
  if (post) return { kind: "post", id: post[1].toLowerCase() };
  const quiz = /^\/q\/([0-9a-f]{8,32})\/?$/i.exec(parsed.pathname);
  if (quiz) return { kind: "quiz", id: `qz_${quiz[1].toLowerCase()}` };
  const talk = /^\/s\/([0-9a-z]{6,32})\/?$/i.exec(parsed.pathname);
  if (talk) return { kind: "talk", id: `live_${talk[1].toLowerCase()}` };
  return null;
}

/** Sahifa «Biz haqimizda» havolasi bilan ochilganmi. Belgi manzildan olib tashlanadi: qayta yuklashda takrorlanmaydi. */
export function takeAboutLink(): boolean {
  const url = new URL(window.location.href);
  if (url.searchParams.get("sahifa") !== ABOUT_PAGE) return false;
  url.searchParams.delete("sahifa");
  window.history.replaceState(null, "", url);
  return true;
}

/** Sahifa suhbatga taklif bilan ochilgan bo'lsa — suhbat id'si. Belgi manzildan olib tashlanadi. */
export function takeTalkLink(): string | null {
  const url = new URL(window.location.href);
  const id = url.searchParams.get(QUERY.talk);
  if (!id) return null;
  url.searchParams.delete(QUERY.talk);
  window.history.replaceState(null, "", url);
  return /^live_[a-z0-9]{6,32}$/.test(id) ? id : null;
}

/** Sahifa ochilishida o'qiladigan ichki manzil (`/?post=…`, `/?viktorina=…`, `/?suhbat=…`). */
export function appLinkPath(link: AppLink): string {
  if (link.kind === "about") return `/?sahifa=${ABOUT_PAGE}`;
  return `/?${QUERY[link.kind]}=${encodeURIComponent(link.id)}`;
}

/**
 * Havola telefon brauzerida (masalan, Telegram ichidagi oynada) ochilgan bo'lsa — ilovani ochadigan manzil.
 * Ilova o'rnatilmagan bo'lsa Android foydalanuvchini saytda qoldiradi. Bir tashrifda bir marta taklif qilinadi.
 */
export function takeAppOffer(): string | null {
  if (detectPlatform() !== "web" || !/Android/i.test(navigator.userAgent)) return null;
  if (window.matchMedia("(display-mode: standalone)").matches) return null;
  const query = new URLSearchParams(window.location.search);
  const post = query.get(QUERY.post);
  const quiz = query.get(QUERY.quiz);
  const talk = query.get(QUERY.talk);
  const path = post ? `/p/${encodeURIComponent(post)}` : quiz ? `/q/${encodeURIComponent(quiz.replace(/^qz_/, ""))}` : talk ? talkPath(talk) : query.get("sahifa") === ABOUT_PAGE ? ABOUT_PATH : null;
  if (!path) return null;
  try {
    if (window.sessionStorage.getItem(OFFERED_KEY)) return null;
    window.sessionStorage.setItem(OFFERED_KEY, "1");
  } catch {
    // Xotira yopiq (maxfiy rejim) — taklif baribir ko'rsatiladi.
  }
  const { host, origin, protocol } = window.location;
  return `intent://${host}${path}#Intent;scheme=${protocol.slice(0, -1)};package=${APP_ID};S.browser_fallback_url=${encodeURIComponent(`${origin}${path}`)};end`;
}
