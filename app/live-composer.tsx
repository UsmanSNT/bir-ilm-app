"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Send } from "lucide-react";
import { LIMITS_LIVE } from "@/shared/contract/live";

/** Ekran shu qadar qisqarsa — klaviatura ochilgan. */
const KEYBOARD_MIN_PX = 140;

/**
 * Izoh yozish maydoni: «Izohlar» tugmasi bosilganda klaviatura bilan birga ochiladi va u bilan birga yopiladi.
 * Android'da klaviatura «orqaga» bilan yopilsa maydon fokusda qoladi, shuning uchun ekran balandligi ham kuzatiladi.
 */
export default function LiveComposer({ draft, onDraft, onSend, onClose }: {
  draft: string;
  onDraft: (text: string) => void;
  onSend: () => void;
  onClose: () => void;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  // Bosish hodisasi ichida (flushSync): telefon klaviaturani faqat shunda ochadi.
  useLayoutEffect(() => inputRef.current?.focus(), []);

  useEffect(() => {
    const close = () => closeRef.current();
    const viewport = window.visualViewport;
    const height = () => viewport?.height ?? window.innerHeight;
    let full = height();
    let width = window.innerWidth;
    let opened = false;
    const onResize = () => {
      // Telefon burildi: to'liq balandlik qaytadan o'lchanadi.
      if (Math.abs(window.innerWidth - width) > 40) { width = window.innerWidth; full = height(); opened = false; return; }
      full = Math.max(full, height());
      const covered = full - height() > KEYBOARD_MIN_PX;
      if (covered) opened = true;
      else if (opened) close();
    };
    (viewport ?? window).addEventListener("resize", onResize);
    // Ilovada klaviatura plagini aytadi (balandlik o'zgarmagan holatda ham).
    window.addEventListener("keyboardDidHide", close);
    return () => {
      (viewport ?? window).removeEventListener("resize", onResize);
      window.removeEventListener("keyboardDidHide", close);
    };
  }, []);

  // Uzun izoh bir qatorda qochib ketmaydi: maydon yozilgani sari o'sadi (to'rt qatorgacha).
  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [draft]);

  return (
    <form
      className="live-float-form"
      onSubmit={(e) => { e.preventDefault(); onSend(); }}
      onBlur={(e) => {
        // Boshqa ilovaga o'tilganda ham fokus yo'qoladi — unda maydon yopilmaydi, qaytganda klaviatura bilan davom etadi.
        if (document.hasFocus() && !e.currentTarget.contains(e.relatedTarget)) onClose();
      }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
    >
      <textarea
        ref={inputRef}
        rows={1}
        aria-label="Izoh yozing"
        placeholder="Izoh yozing…"
        value={draft}
        onChange={(e) => onDraft(e.target.value)}
        maxLength={LIMITS_LIVE.messageBody}
        enterKeyHint="send"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          onSend();
        }}
      />
      {/* Tugma bosilganda maydon fokusni yo'qotmasin: aks holda klaviatura yopilib, tugma siljib ketadi va izoh yuborilmaydi. */}
      <button aria-label="Izoh yuborish" disabled={!draft.trim()} onMouseDown={(e) => e.preventDefault()}>
        <Send size={17} />
      </button>
    </form>
  );
}
