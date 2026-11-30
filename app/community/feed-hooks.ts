"use client";

import { useEffect, useRef, type RefObject } from "react";

/** Post kamida shu ulushda ko'rinib, shuncha vaqt tursa — «ko'rildi» deb hisoblanadi. */
const VIEW_RATIO = 0.6;
const VIEW_DWELL_MS = 800;
const FLUSH_EVERY_MS = 4000;
const MAX_BATCH = 30;

/**
 * Lentada haqiqatan ko'rilgan postlarni yig'ib, `/api/social` ga to'plam qilib yuboradi.
 * Bir sahifada bir post bir marta yuboriladi; sahifa yashirilganda (ilova yopilganda) ham yetkaziladi.
 * `rescanKey` o'zgarganda (yangi postlar qo'shilganda) yangi kartalar kuzatuvga olinadi.
 */
export function useViewTracker(rootRef: RefObject<HTMLElement | null>, rescanKey: string, enabled: boolean) {
  const sent = useRef(new Set<string>());
  const queue = useRef(new Set<string>());
  const timers = useRef(new Map<Element, number>());
  const observer = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const flush = (keepalive = false) => {
      if (!queue.current.size) return;
      const ids = [...queue.current].slice(0, MAX_BATCH);
      ids.forEach((id) => { queue.current.delete(id); sent.current.add(id); });
      void fetch("/api/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "views", ids }),
        keepalive,
      }).catch(() => {
        // Tarmoq xatosi: keyingi safar qayta urinamiz.
        ids.forEach((id) => { sent.current.delete(id); queue.current.add(id); });
      });
    };
    const pending = timers.current;
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.postId;
        if (!id || sent.current.has(id) || queue.current.has(id)) continue;
        if (entry.isIntersecting && entry.intersectionRatio >= VIEW_RATIO) {
          if (!pending.has(entry.target)) {
            pending.set(entry.target, window.setTimeout(() => { queue.current.add(id); pending.delete(entry.target); }, VIEW_DWELL_MS));
          }
        } else {
          const timer = pending.get(entry.target);
          if (timer !== undefined) { window.clearTimeout(timer); pending.delete(entry.target); }
        }
      }
    }, { threshold: [0, VIEW_RATIO] });
    observer.current = io;
    const interval = window.setInterval(() => flush(), FLUSH_EVERY_MS);
    const onHide = () => { if (document.visibilityState === "hidden") flush(true); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      io.disconnect();
      observer.current = null;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onHide);
      pending.forEach((timer) => window.clearTimeout(timer));
      pending.clear();
      flush(true);
    };
  }, [enabled]);

  useEffect(() => {
    const io = observer.current;
    const root = rootRef.current;
    if (!io || !root) return;
    root.querySelectorAll<HTMLElement>("[data-post-id]").forEach((el) => io.observe(el));
  }, [rootRef, rescanKey, enabled]);
}

/** Lenta oxiridagi belgi ko'rinishga yaqinlashganda keyingi sahifani so'raydi. */
export function useInfiniteScroll(sentinelRef: RefObject<HTMLElement | null>, onReach: () => void, enabled: boolean) {
  const callback = useRef(onReach);
  useEffect(() => { callback.current = onReach; }, [onReach]);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!enabled || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) callback.current();
    }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [sentinelRef, enabled]);
}
