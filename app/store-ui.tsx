"use client";

import { Fragment, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Star } from "lucide-react";
import { normalizeBullets, stripMarkdown } from "@/lib/markdown";
import type { StoreBook } from "@/shared/contract";

type CoverBook = Pick<StoreBook, "title" | "author" | "color" | "coverUrl">;

/** Kitob muqovasi: admin yuklagan rasm, bo'lmasa rangli "Naqsh" muqova. */
export function BookCover({ book, size }: { book: CoverBook; size?: "sm" | "md" | "lg" }) {
  // Eng uzun so'z muqova kengligiga bo'linmasdan sig'ishi uchun shrift o'lchami (cqi = muqova ichki kengligining 1%).
  const longest = Math.max(...book.title.split(/\s+/).map((w) => w.length), 1);
  const titleSize = Math.min(17, 92 / (longest * 0.6));
  return (
    <span className={`zb-cover${size ? ` zb-cover-${size}` : ""}${book.coverUrl ? " has-image" : ""}`} style={{ backgroundColor: book.color }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- muqova serverdagi media yo'li, Next optimizatsiyasi ishlamaydi */}
      {book.coverUrl && <img src={book.coverUrl} alt="" loading="lazy" decoding="async" />}
      <span className="zb-cover-spine" />
      <strong style={{ fontSize: `${titleSize.toFixed(2)}cqi` }}>{book.title}</strong>
      <small>{book.author}</small>
    </span>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="zb-stars" role="img" aria-label={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} fill={value >= i - 0.25 ? "currentColor" : "none"} strokeWidth={1.6} aria-hidden="true" />)}
    </span>
  );
}

/** Baho bo'lmasa hech narsa ko'rsatilmaydi («Hali baho yo'q» yozuvi kerak emas). */
export function RatingLine({ rating, count }: { rating: number; count: number }) {
  if (!count) return null;
  return <span className="zb-rating"><Star size={13} fill="currentColor" />{rating.toFixed(1)}<span className="zb-muted">({count})</span></span>;
}

/** Baho so'z bilan (1–5); 0 — baho qo'yilmagan. */
export const RATING_WORDS: Readonly<Record<number, string>> = { 1: "Juda yomon", 2: "Yomon", 3: "O‘rtacha", 4: "Yaxshi", 5: "A’lo" };

/**
 * Baho kiritish — WAI-ARIA radiogroup: guruhda bitta Tab to'xtashi, ←/→ (↑/↓), Home/End bilan o'zgaradi.
 * Fokus tanlangan yulduzga o'tadi; baho yo'q bo'lsa — birinchisiga.
 */
export function StarInput({ value, onChange, size = 28 }: { value: number; onChange: (v: number) => void; size?: number }) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = e.key === "ArrowRight" || e.key === "ArrowUp" ? Math.min(5, value + 1)
      : e.key === "ArrowLeft" || e.key === "ArrowDown" ? Math.max(1, value - 1)
        : e.key === "Home" ? 1
          : e.key === "End" ? 5
            : 0;
    if (!next) return;
    e.preventDefault();
    onChange(next);
    buttons.current[next - 1]?.focus();
  };
  const focusable = value || 1;
  return (
    <div className="zb-star-input" role="radiogroup" aria-label="Baho" onKeyDown={onKeyDown}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          ref={(el) => { buttons.current[i - 1] = el; }}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={`${i} yulduz — ${RATING_WORDS[i]}`}
          tabIndex={i === focusable ? 0 : -1}
          onClick={() => onChange(i)}
        >
          <Star size={size} fill={value >= i ? "currentColor" : "none"} strokeWidth={1.5} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/**
 * Uzun matn: dastlab `lines` qator ko'rinadi, «Davomini o'qish» bilan to'liq ochiladi, «Yig'ish» bilan yopiladi.
 * Tugma faqat matn sig'magandagina chiqadi (o'lchab aniqlanadi: kenglik va shrift yuklanishi kuzatiladi).
 * Yopilgan matn DOM'da qoladi — ekran o'quvchi uni to'liq o'qiydi. Kitob almashganda `key` bilan qayta yarating.
 */
export function ExpandableText({ text, lines = 4, className = "" }: { text: string; lines?: number; className?: string }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const collapsing = useRef(false);
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || open) return;
    // Yig'ilganda o'quvchi matn ostida qolib ketmasin: blok ekran tepasidan chiqib ketgan bo'lsa, unga qaytaramiz.
    if (collapsing.current) {
      collapsing.current = false;
      if (el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
    }
    const measure = () => setClipped(el.scrollHeight - el.clientHeight > 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [open, text]);

  const toggle = () => {
    if (open) collapsing.current = true;
    setOpen(!open);
  };

  return (
    <>
      <div
        ref={box}
        id={id}
        className={`sd-expand${open ? " is-open" : clipped ? " is-clipped" : ""}${className ? ` ${className}` : ""}`}
        style={{ "--lines": lines } as CSSProperties}
      >
        <FormattedText text={text} />
      </div>
      {(clipped || open) && (
        <button type="button" className="sd-expand-toggle" aria-expanded={open} aria-controls={id} onClick={toggle}>
          {open ? "Yig‘ish" : "Davomini o‘qish"}
          {open ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
        </button>
      )}
    </>
  );
}

// ── Matn: markdown belgilarsiz ko'rsatish ────────────────────────────

export { stripMarkdown };

function inline(text: string, key: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (/^\*\*[^*]+\*\*$/.test(part) ? <strong key={`${key}${i}`}>{part.slice(2, -2)}</strong> : <Fragment key={`${key}${i}`}>{part}</Fragment>));
}

/**
 * Tavsif va AI javobini chiroyli ko'rsatadi: `## sarlavha` — sarlavha, `- band` — ro'yxat, `**qalin**` — qalin.
 * HTML ishlatilmaydi (React elementlari), shuning uchun xavfsiz.
 */
export function FormattedText({ text, className = "" }: { text: string; className?: string }) {
  const lines = normalizeBullets(text).split("\n").map((l) => l.trim()).filter(Boolean);
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (!list.length) return;
    const items = list;
    blocks.push(<ul key={`u${blocks.length}`}>{items.map((item, i) => <li key={i}>{inline(item, `l${i}`)}</li>)}</ul>);
    list = [];
  };
  lines.forEach((line) => {
    const heading = /^#{1,6}\s*(.+)$/.exec(line);
    const bullet = /^(?:[-*•])\s+(.+)$/.exec(line);
    if (bullet) { list.push(bullet[1]); return; }
    flush();
    if (heading) blocks.push(<h4 key={`h${blocks.length}`}>{inline(heading[1], "h")}</h4>);
    else blocks.push(<p key={`p${blocks.length}`}>{inline(line, "p")}</p>);
  });
  flush();
  return <div className={`zb-formatted ${className}`}>{blocks}</div>;
}
