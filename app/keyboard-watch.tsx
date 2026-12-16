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

function typingTarget(): boolean {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || !el.matches(TEXT_FIELD)) return false;
  return !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || !el.readOnly;
}

/**
 * Telefonda klaviatura ochiqligini `<html data-keyboard>` belgisi bilan bildiradi.
 * `interactiveWidget: "resizes-content"` sababli klaviatura ochilganda sahifa qisqaradi va pastdagi
 * menyu klaviatura ustiga chiqib qoladi: CSS shu belgi bilan menyu va suzuvchi tugmalarni yashiradi.
 * Android'da «orqaga» bilan klaviatura yopilsa maydon fokusda qolishi mumkin — shuning uchun ekran
 * balandligi ham kuzatiladi: balandlik tiklansa, belgi olib tashlanadi.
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
      if (open) { shrank = true; window.clearTimeout(timer); set(typingTarget()); return; }
      if (shrank) { shrank = false; set(false); }
    };

    const onFocusIn = () => {
      if (!typingTarget()) return;
      set(true);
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
      set(false);
    };
  }, []);
  return null;
}
