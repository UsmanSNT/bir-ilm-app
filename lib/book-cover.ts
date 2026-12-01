/**
 * Kitob muqovasi ranglari.
 *
 * Muqova kitobning o'z rangidan chiziladi: yuqori qismi biroz yorqinroq, pastki qismi
 * to'qroq. Pastki qismdagi nom o'qilishi uchun matn rangi (oq yoki to'q) WCAG AA
 * (kontrast ≥ 4.5:1) bo'yicha tanlanadi — rang qanday bo'lmasin, nom ko'rinib turadi.
 */

export type Rgb = readonly [number, number, number];

export type CoverTones = {
  /** Muqova tepasi (gradient boshi). */
  top: string;
  /** Muqova pastki qismi (gradient oxiri, nom shu yerda). */
  bottom: string;
  /** Muqovadagi matn rangi. */
  ink: string;
};

const FALLBACK_COLOR = "#1e2f6e";
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const INK_DARK: Rgb = [0x1b, 0x1a, 0x2e];
const MIN_CONTRAST = 4.5;
const MAX_DARKEN_STEPS = 12;

/** `#RRGGBB` → RGB; boshqa ko'rinish bo'lsa null. */
export function parseHexColor(value: string): Rgb | null {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(color: Rgb): string {
  return `#${color.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

/** `amount` (0..1) ulushda `target` tomon siljitadi. Natija butun kanallarga yaxlitlanadi — kontrast chiqarilgan rang bilan bir xil bo'lsin. */
function mix(color: Rgb, target: Rgb, amount: number): Rgb {
  const at = (i: 0 | 1 | 2): number => Math.round(color[i] + (target[i] - color[i]) * amount);
  return [at(0), at(1), at(2)];
}

/** WCAG 2.x nisbiy yorqinlik. */
function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Pastki rang ustidagi eng o'qiladigan matn rangi (oq yoki to'q). */
function inkFor(background: Rgb): Rgb {
  return contrastRatio(WHITE, background) >= contrastRatio(INK_DARK, background) ? WHITE : INK_DARK;
}

export function coverTones(color: string): CoverTones {
  const base = parseHexColor(color) ?? parseHexColor(FALLBACK_COLOR) ?? BLACK;
  let bottom = mix(base, BLACK, 0.3);
  // Och ranglarda ham nom o'qilishi uchun pastni kerak bo'lsa to'qlashtiramiz.
  for (let step = 0; step < MAX_DARKEN_STEPS && contrastRatio(inkFor(bottom), bottom) < MIN_CONTRAST; step++) {
    bottom = mix(bottom, BLACK, 0.12);
  }
  return {
    top: toHex(mix(base, WHITE, 0.14)),
    bottom: toHex(bottom),
    ink: toHex(inkFor(bottom)),
  };
}
