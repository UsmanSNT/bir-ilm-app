/**
 * Do'kon chatining jonli yangilanishi (mijoz tomoni).
 *
 * Bitta umumiy WebSocket (jonli suhbat serveri, `st:` xabarlari) — sahifadagi barcha do'kon ekranlari
 * unga obuna bo'ladi. Server faqat «o'zgardi» belgisini yuboradi; ekran ma'lumotni HTTP orqali qayta oladi.
 * Ulanish uzilsa avtomatik qayta ulanadi, shu orada `useStoreRefresh` tezroq so'rovga (polling) o'tadi.
 */
"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { STORE_LIVE_POLL_MS, type StoreLiveServerMessage } from "@/shared/contract";
import { API_PREFIX } from "./config";
import { resolveWsUrl } from "./live-client";

export type StoreChange = { userIds: string[]; orderIds: string[] };
type Listener = (change: StoreChange) => void;

const listeners = new Set<Listener>();
const stateListeners = new Set<(live: boolean) => void>();
let socket: WebSocket | null = null;
let live = false;
let denied = false;
let attempt = 0;
let retry: ReturnType<typeof setTimeout> | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;

function setLive(next: boolean) {
  if (live === next) return;
  live = next;
  for (const fn of stateListeners) fn(next);
}

async function fetchToken(): Promise<string | null> {
  const res = await fetch(`${API_PREFIX}/auth/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ platform: "web", wantToken: true }),
  });
  if (!res.ok) return null;
  const body = (await res.json().catch(() => ({}))) as { data?: { token?: string | null } };
  return body.data?.token ?? null;
}

function scheduleReconnect() {
  if (retry || denied || !listeners.size) return;
  const delay = Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
  attempt += 1;
  retry = setTimeout(() => {
    retry = null;
    void connect();
  }, delay);
}

async function connect() {
  if (socket || denied || typeof WebSocket === "undefined") return;
  let token: string | null = null;
  try {
    token = await fetchToken();
  } catch {
    token = null;
  }
  if (!token) return scheduleReconnect();
  if (socket || !listeners.size) return;

  const ws = new WebSocket(resolveWsUrl());
  socket = ws;
  ws.onopen = () => ws.send(JSON.stringify({ type: "st:watch", token }));
  ws.onmessage = (event) => {
    let msg: StoreLiveServerMessage;
    try {
      msg = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (msg.type === "st:ready") {
      attempt = 0;
      setLive(true);
    } else if (msg.type === "st:changed") {
      for (const fn of [...listeners]) fn({ userIds: msg.userIds, orderIds: msg.orderIds });
    } else if (msg.type === "st:denied") {
      denied = true;
      ws.close();
    }
  };
  ws.onclose = () => {
    if (socket === ws) socket = null;
    setLive(false);
    scheduleReconnect();
  };
  ws.onerror = () => ws.close();
}

function disconnectSoon() {
  // Ekranlar almashganda ulanish uzilib-ulanmasin: oxirgi obunachi ketgach biroz kutiladi.
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    idle = null;
    if (listeners.size) return;
    if (retry) clearTimeout(retry);
    retry = null;
    socket?.close();
    socket = null;
    setLive(false);
  }, 5_000);
}

/** O'zgarish belgisiga obuna. Qaytgan funksiya obunani bekor qiladi. */
export function subscribeStoreChanges(fn: Listener): () => void {
  listeners.add(fn);
  if (idle) {
    clearTimeout(idle);
    idle = null;
  }
  void connect();
  return () => {
    listeners.delete(fn);
    if (!listeners.size) disconnectSoon();
  };
}

/** Hisobga kirish/chiqishdan keyin: rad etilgan ulanishni qayta urinib ko'rish uchun. */
export function resetStoreLive() {
  denied = false;
  attempt = 0;
  socket?.close();
  socket = null;
  if (listeners.size) void connect();
}

/** Jonli ulanish bormi (belgi uchun: «jonli» / «qayta ulanmoqda»). */
export function useStoreLiveState(): boolean {
  return useSyncExternalStore(
    (notify) => {
      stateListeners.add(notify);
      return () => {
        stateListeners.delete(notify);
      };
    },
    () => live,
    () => false,
  );
}

/**
 * Ekran ma'lumotini yangilab turadi: o'zgarish belgisi kelganda (filtr mos bo'lsa) darhol,
 * qolgan paytda — ulanish bo'lsa kamdan-kam, bo'lmasa tez-tez. Sahifa yashirin bo'lsa so'ramaydi.
 */
export function useStoreRefresh(refresh: () => void, options: { enabled?: boolean; match?: (change: StoreChange) => boolean } = {}) {
  const { enabled = true } = options;
  const refreshRef = useRef(refresh);
  const matchRef = useRef(options.match);
  useEffect(() => {
    refreshRef.current = refresh;
    matchRef.current = options.match;
  });
  const isLive = useStoreLiveState();

  useEffect(() => {
    if (!enabled) return;
    return subscribeStoreChanges((change) => {
      if (!matchRef.current || matchRef.current(change)) refreshRef.current();
    });
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      refreshRef.current();
    }, isLive ? STORE_LIVE_POLL_MS.live : STORE_LIVE_POLL_MS.fallback);
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshRef.current();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, isLive]);
}
