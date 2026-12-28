"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";

const MAX = 5;
/** Ikki marta bosilganda va tugma bilan. */
const TAP_SCALE = 2.5;
const STEP = 1.6;
const DOUBLE_TAP_MS = 300;
/** Shundan kam siljish — bosish, ko'pi — surish. */
const TAP_SLOP = 10;
const SWIPE = 50;

type View = { scale: number; x: number; y: number };
type Point = { x: number; y: number };
const REST: View = { scale: 1, x: 0, y: 0 };

/**
 * Kattalashadigan rasm: ikki barmoq bilan ochish, ikki marta bosish, sichqoncha g'ildiragi, `+`/`−` tugmalari.
 * Kattalashganda bir barmoq (yoki sichqoncha) rasmni suradi; asl o'lchamda yonga surish — keyingi rasm.
 * Ko'rinish `transform` orqali to'g'ridan-to'g'ri yoziladi: barmoq harakatida React qayta chizmaydi.
 */
export function ZoomImage({ src, onSwipe, onClose }: { src: string; onSwipe?: (step: number) => void; onClose: () => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const view = useRef<View>(REST);
  const pointers = useRef(new Map<number, Point>());
  const start = useRef<Point | null>(null);
  /** Harakatda ikki barmoq qatnashgan yoki rasm surilgan: u bosish ham, varaqlash ham emas. */
  const consumed = useRef(false);
  const lastTap = useRef<{ at: number; point: Point } | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const apply = useCallback((next: View, smooth = false) => {
    const box = frame.current;
    const img = image.current;
    if (!box || !img) return;
    const scale = Math.min(MAX, Math.max(1, next.scale));
    // Rasm chetidan nari surilmaydi: ekrandan katta qismi qancha bo'lsa, siljish ham shuncha.
    const limitX = Math.max(0, (img.offsetWidth * scale - box.clientWidth) / 2);
    const limitY = Math.max(0, (img.offsetHeight * scale - box.clientHeight) / 2);
    const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));
    view.current = scale === 1 ? REST : { scale, x: clamp(next.x, limitX), y: clamp(next.y, limitY) };
    img.style.transition = smooth ? "transform .22s ease-out" : "none";
    img.style.transform = `translate(${view.current.x}px, ${view.current.y}px) scale(${view.current.scale})`;
    setZoomed(view.current.scale > 1);
  }, []);

  /** Ekran nuqtasi — ramka markaziga nisbatan. */
  const fromCenter = (point: Point): Point => {
    const box = frame.current!.getBoundingClientRect();
    return { x: point.x - box.left - box.width / 2, y: point.y - box.top - box.height / 2 };
  };

  /** Masshtabni o'zgartiradi: `at` nuqtasi ostidagi joy o'z o'rnida qoladi. */
  const zoomTo = useCallback((target: number, at: Point = { x: 0, y: 0 }, smooth = false) => {
    const { scale, x, y } = view.current;
    const ratio = Math.min(MAX, Math.max(1, target)) / scale;
    apply({ scale: scale * ratio, x: at.x - (at.x - x) * ratio, y: at.y - (at.y - y) * ratio }, smooth);
  }, [apply]);

  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    // React g'ildirak hodisasini passiv tinglaydi — sahifa aylanishini to'xtatish uchun o'zimiz ulaymiz.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomTo(view.current.scale * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), fromCenter({ x: e.clientX, y: e.clientY }));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "+" || e.key === "=") zoomTo(view.current.scale * STEP, undefined, true);
      if (e.key === "-") zoomTo(view.current.scale / STEP, undefined, true);
      if (e.key === "0") apply(REST, true);
    };
    const onResize = () => apply(view.current);
    box.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      box.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [apply, zoomTo]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!pointers.current.size) {
      start.current = { x: e.clientX, y: e.clientY };
      consumed.current = false;
    } else consumed.current = true;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, now);
    if (other) {
      const distance = (p: Point) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      const middle = (p: Point) => fromCenter({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
      const from = middle(before);
      const to = middle(now);
      const { scale, x, y } = view.current;
      const ratio = Math.min(MAX, Math.max(1, (scale * distance(now)) / distance(before))) / scale;
      apply({ scale: scale * ratio, x: to.x - (from.x - x) * ratio, y: to.y - (from.y - y) * ratio });
    } else if (view.current.scale > 1) {
      if (start.current && Math.hypot(now.x - start.current.x, now.y - start.current.y) > TAP_SLOP) consumed.current = true;
      apply({ ...view.current, x: view.current.x + now.x - before.x, y: view.current.y + now.y - before.y });
    }
  };

  const onPointerEnd = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId) || pointers.current.size) return;
    const from = start.current;
    start.current = null;
    if (e.type === "pointercancel" || consumed.current || !from) return;
    const point = { x: e.clientX, y: e.clientY };
    const dx = point.x - from.x;
    const dy = point.y - from.y;
    if (Math.hypot(dx, dy) > TAP_SLOP) {
      if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) onSwipe?.(dx < 0 ? 1 : -1);
      return;
    }
    const previous = lastTap.current;
    const at = e.timeStamp;
    if (previous && at - previous.at < DOUBLE_TAP_MS && Math.hypot(point.x - previous.point.x, point.y - previous.point.y) < 40) {
      lastTap.current = null;
      if (view.current.scale > 1) apply(REST, true);
      else zoomTo(TAP_SCALE, fromCenter(point), true);
      return;
    }
    lastTap.current = { at, point };
    // Rasm tashqarisidagi bo'sh joy bosilsa — oyna yopiladi.
    const rect = image.current?.getBoundingClientRect();
    const inside = rect && point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
    if (!inside) onClose();
  };

  return (
    <>
      <div
        ref={frame}
        className={`rt-zoom${zoomed ? " is-zoomed" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <img ref={image} src={src} alt="" draggable={false} />
      </div>
      <div className="rt-zoom-tools" role="group" aria-label="Rasm o‘lchami">
        <button type="button" onClick={() => zoomTo(view.current.scale / STEP, undefined, true)} disabled={!zoomed} aria-label="Kichraytirish"><Minus size={20} /></button>
        <button type="button" onClick={() => zoomTo(view.current.scale * STEP, undefined, true)} aria-label="Kattalashtirish"><Plus size={20} /></button>
      </div>
    </>
  );
}
