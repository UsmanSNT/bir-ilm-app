"use client";

import { useEffect } from "react";

/** Matn yoziladigan maydonlar (klaviatura ochadiganlar). */
const TEXT_FIELD =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="range"]):not([type="file"]):not([type="color"]):not([type="image"]):not([type="hidden"]), textarea, select, [contenteditable=""], [contenteditable="true"]';

/** Ekran shu qadar qisqarsa — klaviatura ochiq deb hisoblanadi. */
const KEYBOARD_MIN_PX = 140;
/** Fokusdan keyin ekran qisqarmasa (tashqi klaviatura) — belgi olib tashlanadi. */
const NO_KEYBOARD_MS = 1200;
/**
 * Maydondan chiqilgach menyu shuncha kutib qaytadi. Tugma bosilganda maydon bosish o'rtasida
 * (mousedown'da) fokusni yo'qotadi; menyu darhol qaytsa, mouseup uning ustiga tushadi va «click»
 * tugmaga yetmaydi (birinchi bosish yo'qoladi). Kutish bosish tugashiga ulgurishi uchun.
 */
const REVEAL_DELAY_MS = 250;
/** Klaviatura ochilish animatsiyasida ekran bir necha marta qisqaradi — oxirgisidan keyin shuncha kutiladi. */
const SETTLE_MS = 120;
/** Maydon bilan klaviatura (yoki yopishqoq navbar) orasida qoladigan eng kam bo'shliq. */
const FIELD_GAP_PX = 12;

function typingTarget(): boolean {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || !el.matches(TEXT_FIELD)) return false;
  return !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || !el.readOnly;
}

/** Ekran tepasini egallab turgan yopishqoq panelning pastki cheti (maydon shu panel ichida bo'lsa — hisobga olinmaydi). */
function coveredTop(field: HTMLElement, x: number): number {
  let bottom = 0;
  for (const layer of document.elementsFromPoint(x, bottom + 1)) {
    for (let node: Element | null = layer; node && node !== document.body; node = node.parentElement) {
      if (node.contains(field)) break;
      const { position } = getComputedStyle(node);
      if (position === "sticky" || position === "fixed") { bottom = Math.max(bottom, node.getBoundingClientRect().bottom); break; }
    }
  }
  return bottom;
}

/**
 * Yozilayotgan maydon klaviatura yoki navbar ortida qolgan bo'lsa, uni ko'rinadigan joyga keltiradi.
 * Ko'rinib turgan maydonga tegilmaydi. Ekranning yarmidan baland maydonda (uzun matn) kursorni
 * brauzerning o'zi kuzatadi.
 */
function keepFieldVisible(): void {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !typingTarget()) return;
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const height = viewport?.height ?? window.innerHeight;
  const rect = field.getBoundingClientRect();
  if (rect.height > height / 2) return;
  const from = Math.max(top, coveredTop(field, rect.left + rect.width / 2));
  if (rect.top >= from && rect.bottom + FIELD_GAP_PX <= top + height) return;
  field.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
}

/**
 * Telefonda klaviatura ochiqligini `<html data-keyboard>` belgisi bilan bildiradi.
 * `interactiveWidget: "resizes-content"` sababli klaviatura ochilganda sahifa qisqaradi va pastdagi
 * menyu klaviatura ustiga chiqib qoladi: CSS shu belgi bilan menyu va suzuvchi tugmalarni yashiradi.
 * Android'da «orqaga» bilan klaviatura yopilsa maydon fokusda qolishi mumkin — shuning uchun ekran
 * balandligi ham kuzatiladi: balandlik tiklansa, belgi olib tashlanadi.
 * Klaviatura ochilgach yoki boshqa maydonga o'tilgach, yozilayotgan maydon ko'rinib turishi ta'minlanadi.
 */
export default function KeyboardWatch() {
  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const root = document.documentElement;
    const height = () => window.visualViewport?.height ?? window.innerHeight;
    let full = height();
    let width = window.innerWidth;
    let shrank = false;
    let timer = 0;
    let reveal = 0;
    let pressed = false;
    let settle = 0;

    const keepVisibleSoon = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(keepFieldVisible, SETTLE_MS);
    };

    const set = (open: boolean) => {
      if (open) root.dataset.keyboard = "open";
      else delete root.dataset.keyboard;
    };

    const onResize = () => {
      // Burilish yoki oyna eni o'zgarsa — to'liq balandlik qaytadan o'lchanadi.
      if (Math.abs(window.innerWidth - width) > 40) { width = window.innerWidth; full = height(); shrank = false; }
      const h = height();
      if (h > full) full = h;
      const open = full - h > KEYBOARD_MIN_PX;
      if (open) { shrank = true; window.clearTimeout(timer); set(typingTarget()); keepVisibleSoon(); return; }
      if (shrank) { shrank = false; set(false); }
    };

    const onFocusIn = () => {
      if (!typingTarget()) return;
      set(true);
      // Klaviatura allaqachon ochiq: keyingi maydonga o'tildi, ekran o'lchami o'zgarmaydi.
      if (shrank) keepVisibleSoon();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { if (!shrank) set(false); }, NO_KEYBOARD_MS);
    };

    const revealIfDone = () => {
      // Barmoq/sichqoncha hali bosib turgan bo'lsa — qo'yib yuborilgunicha kutamiz.
      if (pressed) { reveal = window.setTimeout(revealIfDone, REVEAL_DELAY_MS); return; }
      // Bir maydondan boshqasiga o'tishda belgi o'chib-yonmasin.
      if (!typingTarget()) { window.clearTimeout(timer); set(false); }
    };

    const onFocusOut = () => {
      window.clearTimeout(reveal);
      reveal = window.setTimeout(revealIfDone, REVEAL_DELAY_MS);
    };
    const onPointerDown = () => { pressed = true; };
    const onPointerUp = () => { pressed = false; };

    const viewport = window.visualViewport;
    (viewport ?? window).addEventListener("resize", onResize);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
    document.addEventListener("pointerup", onPointerUp, { capture: true, passive: true });
    document.addEventListener("pointercancel", onPointerUp, { capture: true, passive: true });
    return () => {
      (viewport ?? window).removeEventListener("resize", onResize);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("pointerdown", onPointerDown, { capture: true });
      document.removeEventListener("pointerup", onPointerUp, { capture: true });
      document.removeEventListener("pointercancel", onPointerUp, { capture: true });
      window.clearTimeout(timer);
      window.clearTimeout(reveal);
      window.clearTimeout(settle);
      set(false);
    };
  }, []);
  return null;
}
