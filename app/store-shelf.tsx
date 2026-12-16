"use client";

/**
 * Bozor vitrinasi — «javon qirralari»: kitoblar javonda qirrasi bilan turadi.
 * Qirra tanlanganda kitob javondan chiqib, 3D aylanib muqovasini ko'rsatadi; yonida nomi, narxi va tugmalar.
 * Faqat CSS 3D (transform) — kutubxona yo'q. Qirralar — tablar (WAI-ARIA Tabs), chiqqan kitob — tabpanel.
 */
import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { inStock, type StoreBook } from "@/shared/contract";
import { coverTones } from "@/lib/book-cover";
import { bookDepth, pullOffset, spineHeight, spineWidth, type PullOffset } from "@/lib/store-shelf";
import { AddToCartIcon, Price, StockNote } from "./store-kit";
import { BookCover, RatingLine } from "./store-ui";

const SWIPE_PX = 36;

/** Javondan chiqish animatsiyasining boshi: tanlangan qirraning 3D kitob joyiga nisbatan siljishi va o'lchami. */
type Pull = PullOffset & { id: string };

/** Qirra rangi va undagi yozuv rangi (WCAG AA kontrast `coverTones` da kafolatlangan). */
function spineVars(book: StoreBook): Record<string, string> {
  const tones = coverTones(book.color);
  return { "--spine": tones.bottom, "--spine-ink": tones.ink };
}

const labelOf = (book: StoreBook) => (book.author ? `${book.title}, ${book.author}` : book.title);

export function SpineShelf({ books, onOpen, onAdd }: {
  books: StoreBook[];
  onOpen: (book: StoreBook) => void;
  onAdd: (book: StoreBook) => void;
}) {
  const uid = useId();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pull, setPull] = useState<Pull | null>(null);
  const spines = useRef(new Map<string, HTMLButtonElement>());
  const slot = useRef<HTMLButtonElement>(null);
  const startX = useRef<number | null>(null);
  const swiped = useRef(false);

  const count = books.length;
  if (!count) return null;
  const found = books.findIndex((b) => b.id === activeId);
  const index = found < 0 ? 0 : found;
  const book = books[index];
  const tabs = count > 1;
  const panelId = `${uid}-panel`;
  const tabId = (i: number) => `${uid}-tab-${i}`;

  const select = (id: string) => {
    if (id === book.id) return;
    const from = spines.current.get(id)?.getBoundingClientRect();
    const target = slot.current;
    const offset = from && target
      ? pullOffset(from, target.getBoundingClientRect(), Number.parseFloat(getComputedStyle(target).perspective))
      : null;
    setPull(offset && { id, ...offset });
    setActiveId(id);
  };
  const step = (dir: 1 | -1) => select(books[(index + dir + count) % count].id);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.key === "ArrowRight" ? (index + 1) % count
      : e.key === "ArrowLeft" ? (index - 1 + count) % count
        : e.key === "Home" ? 0
          : e.key === "End" ? count - 1
            : -1;
    if (target < 0) return;
    e.preventDefault();
    const id = books[target].id;
    select(id);
    spines.current.get(id)?.focus();
  };

  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (!tabs || Math.abs(dx) < SWIPE_PX) return;
    swiped.current = true;
    step(dx < 0 ? 1 : -1);
  };
  // Surish oxirida keladigan «click» tugmani bosmasin.
  const onClickCapture = (e: MouseEvent<HTMLElement>) => {
    if (!swiped.current) return;
    swiped.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const pulled = pull && pull.id === book.id ? pull : null;
  const bookStyle = {
    "--d": bookDepth(book.pages),
    ...(pulled ? { "--fx": `${pulled.x}px`, "--fy": `${pulled.y}px`, "--fs": pulled.scale } : {}),
  } as CSSProperties;

  return (
    <section
      className="sd-shelf"
      aria-label="Tavsiya etilgan kitoblar"
      onPointerDown={(e) => { startX.current = e.clientX; swiped.current = false; }}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { startX.current = null; }}
      onClickCapture={onClickCapture}
    >
      <div className="sd-shelf-in">
        <div className="sd-show" id={panelId} role={tabs ? "tabpanel" : undefined} aria-labelledby={tabs ? tabId(index) : undefined}>
          <button ref={slot} type="button" className="sd-show-slot" aria-label={`${book.title} haqida`} onClick={() => onOpen(book)}>
            <span key={book.id} className={`sd-book3d${pulled ? " is-pulled" : ""}`} style={bookStyle} aria-hidden="true">
              <span className="sd-book3d-front"><BookCover book={book} /></span>
              <span className="sd-book3d-spine sd-spine-skin" style={spineVars(book) as CSSProperties}>
                <span className="sd-spine-title">{book.title}</span>
              </span>
            </span>
          </button>
          {/* Hamma kitob ma'lumoti bitta katakda ustma-ust: katak balandligi eng uzuniga teng bo'ladi,
              kitob almashganda javon sakramaydi. Faqat tanlangani ko'rinadi (qolganlari inert). */}
          <div className="sd-show-infos">
            {books.map((b) => {
              const active = b.id === book.id;
              return (
                <div key={b.id} className={`sd-show-info${active ? " is-active" : ""}`} inert={!active}>
                  <strong className="sd-show-title">{b.title}</strong>
                  {b.author && <span className="sd-show-author">{b.author}</span>}
                  <RatingLine rating={b.rating} count={b.reviews} />
                  <Price book={b} />
                  <StockNote stock={b.stock} />
                  <div className="sd-show-actions">
                    <button type="button" className="sd-btn is-primary" onClick={() => onOpen(b)}>Ko‘rish</button>
                    {inStock(b) && (
                      <button
                        type="button"
                        className="sd-btn is-ghost sd-show-add"
                        onClick={() => onAdd(b)}
                        aria-label={`${b.title}ni savatga qo‘shish`}
                        title="Savatga"
                      >
                        <AddToCartIcon />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {tabs && (
          <div className="sd-spines" role="tablist" aria-label="Javondagi kitoblar" onKeyDown={onKeyDown}>
            {books.map((b, i) => {
              const selected = i === index;
              return (
                <button
                  key={b.id}
                  ref={(el) => {
                    if (el) spines.current.set(b.id, el);
                    else spines.current.delete(b.id);
                  }}
                  type="button"
                  role="tab"
                  id={tabId(i)}
                  aria-selected={selected}
                  aria-controls={panelId}
                  aria-label={labelOf(b)}
                  tabIndex={selected ? 0 : -1}
                  className={`sd-spine sd-spine-skin${selected ? " is-active" : ""}`}
                  style={{ ...spineVars(b), "--w": `${spineWidth(b.pages)}px`, "--h": spineHeight(b.id) } as CSSProperties}
                  onClick={() => select(b.id)}
                >
                  <span className="sd-spine-title" aria-hidden="true">{b.title}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="sd-plank" aria-hidden="true" />
      </div>
    </section>
  );
}
