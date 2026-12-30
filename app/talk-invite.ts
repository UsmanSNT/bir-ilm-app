/**
 * Suhbatga chaqirish: taklif havolasi (`birilm.uz/s/…`) va «shu suhbatni och» so'rovi.
 *
 * So'rov qurilmada saqlanadi: mehmon avval hisobiga kiradi (sahifa qayta yuklanadi, ba'zan Telegram ochilib,
 * ilova fonga o'tadi), kirgach suhbat o'zi ochiladi. Muddati o'tgan so'rov ishlatilmaydi.
 */
import { siteOrigin } from "@/lib/api/config";
import { talkPath } from "@/lib/app-link";
import type { LiveSession } from "@/shared/contract/live";
import { koreaStamp } from "./talk-format";
import { shareLink, type ShareResult } from "./share-link";

const KEY = "birilm:open-talk";
const TTL_MS = 15 * 60_000;
export const OPEN_TALK_EVENT = "bir-open-talk";

/** `announce: false` — faqat eslab qolinadi: kirgandan keyin, sahifa qayta ochilganda bajariladi. */
export function requestTalk(id: string, announce = true): void {
  try { localStorage.setItem(KEY, JSON.stringify({ id, at: Date.now() })); } catch { /* shaxsiy rejim: hodisaning o'zi yetadi */ }
  if (announce) window.dispatchEvent(new CustomEvent(OPEN_TALK_EVENT, { detail: id }));
}

export function requestedTalk(): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { id?: unknown; at?: unknown } | null;
    if (typeof saved?.id !== "string" || typeof saved.at !== "number") return null;
    const age = Date.now() - saved.at;
    return age >= 0 && age < TTL_MS ? saved.id : null;
  } catch {
    return null;
  }
}

export function forgetRequestedTalk(): void {
  try { localStorage.removeItem(KEY); } catch { /* shaxsiy rejim */ }
}

export function inviteToTalk(talk: Pick<LiveSession, "id" | "bookTitle" | "title" | "status" | "scheduledAt">): Promise<ShareResult> {
  const name = talk.title && talk.title !== talk.bookTitle ? `«${talk.bookTitle}» — ${talk.title}` : `«${talk.bookTitle}»`;
  const text = talk.status === "live"
    ? `${name}\nJonli suhbat hozir ketyapti — qo‘shiling!`
    : `${name}\nJonli suhbat: ${koreaStamp(talk.scheduledAt)}. Siz ham qo‘shiling!`;
  return shareLink({ title: "Bir Ilm — jonli suhbat", text, url: `${siteOrigin()}${talkPath(talk.id)}` });
}
