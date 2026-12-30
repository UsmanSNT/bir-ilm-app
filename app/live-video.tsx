"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Track } from "livekit-client";

/** Birinchi kadr kelguncha hech narsa ko'rinmaydi: Android WebView aks holda o'zining kulrang «play» rasmini qo'yadi. */
export const NO_POSTER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
/** Ilovaga qaytgach kamera treki qayta ochilishi bir necha yuz millisoniya oladi — video shu paytlarda yana ishga tushiriladi. */
const RESUME_AT_MS = [0, 400, 1200, 2500];

/**
 * Jonli trekni `<video>` ga ulaydi va uni to'xtab qoldirmaydi: ilova fonga o'tganda Android videoni pauza qiladi va
 * qaytganda o'zi davom ettirmaydi — tasvir o'rnida bo'sh ekran qolardi.
 */
export function useLiveVideo(ref: RefObject<HTMLVideoElement | null>, track: Track): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timers: ReturnType<typeof setTimeout>[] = [];
    const play = () => {
      if (el.paused && document.visibilityState === "visible") el.play().catch(() => {});
    };
    const resume = () => {
      timers.forEach(clearTimeout);
      timers = document.visibilityState === "visible" ? RESUME_AT_MS.map((ms) => setTimeout(play, ms)) : [];
    };
    track.attach(el);
    el.addEventListener("pause", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      timers.forEach(clearTimeout);
      el.removeEventListener("pause", resume);
      document.removeEventListener("visibilitychange", resume);
      track.detach(el);
    };
  }, [ref, track]);
}

/** `fit` — tasvir kesilmaydi; `className` — qo'shimcha uslub (masalan, chetlarni to'ldiruvchi xira nusxa). */
export function VideoTrackView({ track, mirror = false, fit = "cover", className = "" }: { track: Track; mirror?: boolean; fit?: "cover" | "contain"; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useLiveVideo(ref, track);
  return (
    <video
      ref={ref}
      className={`live-video-el ${className}`}
      autoPlay
      playsInline
      muted
      poster={NO_POSTER}
      style={{ objectFit: fit, transform: mirror ? "scaleX(-1)" : undefined }}
    />
  );
}
