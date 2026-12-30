"use client";

import { useEffect, useSyncExternalStore } from "react";
import { fetchLiveSessions } from "@/lib/api/live-client";
import type { LiveSession } from "@/shared/contract/live";
import { TALKS_CHANGED } from "./talk-format";

/**
 * Suhbatlar ro'yxati — bosh sahifa va «Suhbatlar» uchun bitta umumiy nusxa. Boshqa odam suhbatni boshlasa yoki
 * tugatsa, bu yerda sahifa yangilanmasdan ko'rinadi: ro'yxat ekran ochiq turganda muntazam, ekranga qaytganda
 * va internet tiklanganda esa darhol so'raladi.
 */
type Talks = {
  sessions: LiveSession[];
  /** `loading` — hali birorta javob kelmagan; `failed` — birinchi javob kelmadi, qayta urinilmoqda. */
  state: "loading" | "ready" | "failed";
};

const POLL_MS = 12_000;
const EMPTY: Talks = { sessions: [], state: "loading" };

let current: Talks = EMPTY;
let raw = "";
/** So'rov raqami: kechikkan eski javob yangi holatni bosib ketmaydi. */
let version = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function publish(next: Talks) {
  const text = JSON.stringify(next);
  if (text === raw) return;
  raw = text;
  current = next;
  listeners.forEach((notify) => notify());
}

export async function refreshTalks(): Promise<void> {
  const mine = ++version;
  try {
    const sessions = await fetchLiveSessions();
    if (mine === version) publish({ sessions, state: "ready" });
  } catch {
    // Aloqa uzilganda ekrandagi ro'yxat joyida qoladi.
    if (mine === version && current.state !== "ready") publish({ sessions: [], state: "failed" });
  }
}

/** Server javobi bilan bitta suhbatni darhol yangilaydi (ro'yxatda yo'q bo'lsa — qo'shadi). */
export function putTalk(talk: LiveSession): void {
  const known = current.sessions.some((s) => s.id === talk.id);
  publish({ ...current, sessions: known ? current.sessions.map((s) => (s.id === talk.id ? talk : s)) : [...current.sessions, talk] });
  // Yo'ldagi eski javob bu o'zgarishni bosib ketmasin: yangi so'rov uni bekor qiladi.
  void refreshTalks();
}

export function dropTalk(id: string): void {
  publish({ ...current, sessions: current.sessions.filter((s) => s.id !== id) });
  void refreshTalks();
}

const refresh = () => void refreshTalks();
const refreshIfVisible = () => { if (document.visibilityState === "visible") refresh(); };

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (!timer) {
    timer = setInterval(refreshIfVisible, POLL_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("online", refresh);
    window.addEventListener(TALKS_CHANGED, refresh);
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size || !timer) return;
    clearInterval(timer);
    timer = null;
    document.removeEventListener("visibilitychange", refreshIfVisible);
    window.removeEventListener("online", refresh);
    window.removeEventListener(TALKS_CHANGED, refresh);
  };
}

export function useTalks(): Talks {
  const talks = useSyncExternalStore(subscribe, () => current, () => EMPTY);
  useEffect(refresh, []);
  return talks;
}
