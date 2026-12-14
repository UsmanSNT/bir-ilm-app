"use client";

/**
 * Bozor vitrinasi: javonda turgan bir nechta kitob muqovasi (karusel). Matn yo'q — faqat muqovalar.
 * O'rtadagi kitob bosilsa sahifasi ochiladi, yondagisi bosilsa o'rtaga keladi; suriladi va o'zi aylanadi.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { StoreBook } from "@/shared/contract";
import { BookCover } from "./store-ui";

const AUTOPLAY_MS = 4500;
const SWIPE_PX = 36;
/** O'rtadan har tomonga nechta kitob ko'rinadi. */
const SIDE = 2;

/** Aylana ro'yxatda `index` ning `active` dan eng qisqa ishorali masofasi. */
function offsetOf(index: number, active: number, count: number): number {
  let d = (((index - active) % count) + count) % count;
  if (d > count / 2) d -= count;
  return d;
}

function slotStyle(d: number): CSSProperties {
  const far = Math.abs(d);
  if (far > SIDE) return { transform: `translateX(${Math.sign(d) * 150}%) scale(.5)`, opacity: 0, zIndex: 0, pointerEvents: "none" };
  const scale = [1, 0.76, 0.58][far];
  // Yon muqovalar o'rtadagisining orqasidan chiqib turadi (siljish o'z kengligiga nisbatan foizda).
  const shift = [0, 62, 112][far] * Math.sign(d);
  return { transform: `translateX(${shift}%) scale(${scale})`, opacity: far === SIDE ? 0.85 : 1, zIndex: 10 - far };
}

export function ShelfCarousel({ books, onOpen }: { books: StoreBook[]; onOpen: (book: StoreBook) => void }) {
  const count = books.length;
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const startX = useRef<number | null>(null);
  const swiped = useRef(false);

  const step = useCallback((dir: 1 | -1) => setActive((i) => (i + dir + count) % count), [count]);

  useEffect(() => {
    if (count < 2 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => step(1), AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [count, paused, step]);

  if (!count) return null;
  const current = active % count;

  const onPointerDown = (e: PointerEvent) => { startX.current = e.clientX; swiped.current = false; };
  const onPointerUp = (e: PointerEvent) => {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) < SWIPE_PX || count < 2) return;
    swiped.current = true;
    step(dx < 0 ? 1 : -1);
  };

  return (
    <section
      className="sd-shelf"
      aria-roledescription="karusel"
      aria-label="Tavsiya etilgan kitoblar"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { startX.current = null; }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="sd-shelf-stage">
        {books.map((book, i) => {
          const d = offsetOf(i, current, count);
          const hidden = Math.abs(d) > SIDE;
          return (
            <button
              key={book.id}
              type="button"
              className="sd-shelf-item"
              style={slotStyle(d)}
              tabIndex={hidden ? -1 : 0}
              aria-hidden={hidden || undefined}
              aria-label={d === 0 ? `${book.title} haqida` : `${book.title}ni ko‘rsatish`}
              onClick={() => {
                if (swiped.current) { swiped.current = false; return; }
                if (d === 0) onOpen(book); else setActive(i);
              }}
            >
              <BookCover book={book} />
            </button>
          );
        })}
      </div>
      {count > 1 && (
        <div className="sd-shelf-dots">
          {books.map((book, i) => (
            <button key={book.id} type="button" aria-label={`${i + 1}-kitob: ${book.title}`} aria-current={i === current || undefined} onClick={() => setActive(i)} />
          ))}
        </div>
      )}
    </section>
  );
}
