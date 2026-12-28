/** Tashriflarni hisoblash (web va mobil ilova uchun bir xil). Xatosi foydalanuvchiga ko'rinmaydi. */
"use client";

import { useEffect } from "react";
import { VISIT_IDLE_MS, type VisitSection } from "@/shared/contract/visits";
import { API_PREFIX } from "./config";

const VISITOR_KEY = "birilm:visitor:v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** `crypto.randomUUID` faqat HTTPS da bor — shuning uchun v4 qo'lda yig'iladi. */
function newVisitorId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

let visitorId: string | null = null;
/** Qurilma IDsi. Xotira yopiq bo'lsa (maxfiy rejim) — faqat shu sahifa ochiq turguncha. */
function getVisitorId(): string {
  if (visitorId) return visitorId;
  try {
    const stored = window.localStorage.getItem(VISITOR_KEY);
    visitorId = stored && UUID.test(stored) ? stored : newVisitorId();
    if (visitorId !== stored) window.localStorage.setItem(VISITOR_KEY, visitorId);
  } catch {
    visitorId ??= newVisitorId();
  }
  return visitorId;
}

let referrerSent = false;
let lastSentAt = 0;
// Ketma-ket yuboriladi: parallel ikki so'rov ikkita tashrif ochmasin.
let queue: Promise<unknown> = Promise.resolve();

function trackView(section: VisitSection): void {
  const referrer = referrerSent ? "" : document.referrer.slice(0, 2000);
  referrerSent = true;
  lastSentAt = Date.now();
  const body = JSON.stringify({ visitorId: getVisitorId(), section, referrer });
  queue = queue
    .then(() => fetch(`${API_PREFIX}/visits`, { method: "POST", credentials: "include", keepalive: true, headers: { "Content-Type": "application/json" }, body }))
    .catch(() => {});
}

/** Bo'lim ko'rinishini hisoblaydi; `null` — hozir hisoblanmaydi. Uzoq tanaffusdan qaytish ham yangi tashrif. */
export function useTrackSection(section: VisitSection | null): void {
  useEffect(() => {
    if (!section) return;
    trackView(section);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastSentAt > VISIT_IDLE_MS) trackView(section);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [section]);
}
