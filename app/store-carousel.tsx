"use client";

/**
 * Market tepasidagi aylanuvchi joy: do'konlar bannerlari va marketning o'z slaydlari (tartibi serverdan, admin boshqaradi).
 * Tayyor slaydlarda rasm yuklanmagan bo'lsa public/assets/market/*.jpg, kitob tanlanmagan bo'lsa yangi yoki chegirmadagilar chiqadi.
 * Avtomatik aylanish: kursor yoki fokus ustida bo'lsa, pauza bosilsa yoki «harakatni kamaytirish» yoqilsa to'xtaydi.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Pause, Play, Store } from "lucide-react";
import { formatPrice, priceOf, type BannerLayout, type MarketSlide, type MarketSlideSource, type StoreBook } from "@/shared/contract";
import { availableFirst } from "@/lib/store-related";
import { BookCover } from "./store-ui";

const INTERVAL_MS = 6500;
/** Tayyor slaydlarning asl rasmlari. */
export const DEFAULT_SLIDE_IMAGES: Partial<Record<MarketSlideSource, string>> = { new: "/assets/market/javon.jpg", sale: "/assets/market/oqshom.jpg", open: "/assets/market/kocha.jpg" };

export type Slide = {
  key: string;
  title: string;
  text: string;
  layout: BannerLayout;
  image: string | null;
  color: string;
  books: StoreBook[];
  shopName?: string;
  action: { label: string; run: () => void };
};

type Actions = { onShopSlug: (slug: string) => void; onSale: () => void; onNew: () => void; onOpenShop: () => void; onBook: (id: string) => void; onShops: () => void };

/** Slaydda chiqadigan kitoblar: tanlanganlari, tanlanmagan bo'lsa tayyor slaydlarda avtomatik. */
export function slideBooks(source: MarketSlideSource, bookIds: string[], books: StoreBook[]): StoreBook[] {
  if (bookIds.length) return bookIds.flatMap((id) => books.find((b) => b.id === id) ?? []);
  if (source === "new") return availableFirst([...books].sort((a, b) => b.createdAt.localeCompare(a.createdAt))).slice(0, 3);
  if (source === "sale") return availableFirst(books.filter((b) => b.salePrice > 0)).slice(0, 3);
  return [];
}

/** Serverdagi slaydlar → karusel. Chegirma yo'q paytda «chegirmalar» slaydi chiqmaydi. */
export function useMarketSlides(items: MarketSlide[], books: StoreBook[], { onShopSlug, onSale, onNew, onOpenShop, onBook, onShops }: Actions): Slide[] {
  return useMemo(() => {
    const actionOf = ({ source, shopSlug }: MarketSlide, own: StoreBook[]): Slide["action"] => {
      if (shopSlug) return { label: "Do‘konga o‘tish", run: () => onShopSlug(shopSlug) };
      if (source === "new") return { label: "Yangi kitoblar", run: onNew };
      if (source === "sale") return { label: "Chegirmalar", run: onSale };
      if (source === "open") return { label: "Do‘kon ochish", run: onOpenShop };
      if (own.length) return { label: "Kitobni ko‘rish", run: () => onBook(own[0].id) };
      return { label: "Do‘konlar", run: onShops };
    };
    const toSlide = (item: MarketSlide): Slide => {
      const own = slideBooks(item.source, item.bookIds, books);
      return {
        key: item.key, title: item.title, text: item.text, layout: item.layout, color: item.color, shopName: item.shopName ?? undefined,
        image: item.imageUrl ?? DEFAULT_SLIDE_IMAGES[item.source] ?? null,
        books: own,
        action: actionOf(item, own),
      };
    };
    return items.map(toSlide).filter((slide, i) => items[i].source !== "sale" || slide.books.length > 0);
  }, [items, books, onShopSlug, onSale, onNew, onOpenShop, onBook, onShops]);
}

export function SlideView({ slide, onOpen, preview = false }: { slide: Slide; onOpen: (book: StoreBook) => void; preview?: boolean }) {
  const one = slide.layout === "spotlight" ? slide.books[0] : undefined;
  const fan = slide.layout === "books" ? slide.books.slice(0, 3) : [];
  const Heading = preview ? "strong" : "h2";
  return (
    <div className={`mk-slide is-${slide.layout}`} style={{ "--shop": slide.color } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element -- fon rasmi serverdagi media yo'li */}
      {slide.image && <img className="mk-bg" src={slide.image} alt="" decoding="async" />}
      <div className="mk-copy">
        {slide.shopName && <span className="mk-shop"><Store size={14} aria-hidden="true" />{slide.shopName}</span>}
        <Heading className="mk-title">{slide.title}</Heading>
        {slide.text && <p>{slide.text}</p>}
        <button type="button" className="mk-cta" onClick={slide.action.run} tabIndex={preview ? -1 : undefined}>{slide.action.label}<ArrowRight size={16} aria-hidden="true" /></button>
      </div>
      {fan.length > 0 && (
        <div className="mk-fan" data-count={fan.length}>
          {fan.map((b) => <button key={b.id} type="button" onClick={() => onOpen(b)} aria-label={`${b.title} haqida`} tabIndex={preview ? -1 : undefined}><BookCover book={b} /></button>)}
        </div>
      )}
      {one && (
        <button type="button" className="mk-one" onClick={() => onOpen(one)} tabIndex={preview ? -1 : undefined}>
          <BookCover book={one} />
          <span><strong>{one.title}</strong><small>{one.author}</small><b>{formatPrice(priceOf(one))}{one.salePrice > 0 && <s>{formatPrice(one.price)}</s>}</b></span>
        </button>
      )}
    </div>
  );
}

export function MarketCarousel({ slides, onOpen }: { slides: Slide[]; onOpen: (book: StoreBook) => void }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [held, setHeld] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const count = slides.length;
  const current = count ? index % count : 0;
  const running = !paused && !held && count > 1;

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setIndex((current + 1) % count), INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [running, current, count]);

  if (!count) return null;
  const turn = (n: number) => setIndex((current + n + count) % count);
  return (
    <section
      className="mk-carousel"
      aria-roledescription="karusel"
      aria-label="Do‘konlar takliflari"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={(e) => { if (e.target.matches(":focus-visible")) setHeld(true); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false); }}
      onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => {
        const from = touch.current;
        touch.current = null;
        if (!from) return;
        const dx = e.changedTouches[0].clientX - from.x;
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - from.y)) turn(dx < 0 ? 1 : -1);
      }}
    >
      <div className="mk-stage" aria-live={running ? "off" : "polite"}>
        {slides.map((slide, i) => (
          <div key={slide.key} className={`mk-layer${i === current ? " is-current" : ""}`} role="group" aria-roledescription="slayd" aria-label={`${i + 1} / ${count}`} inert={i !== current}>
            <SlideView slide={slide} onOpen={onOpen} />
          </div>
        ))}
      </div>
      {count > 1 && (
        <div className="mk-nav">
          <button type="button" onClick={() => turn(-1)} aria-label="Oldingi"><ArrowLeft size={17} /></button>
          <div className="mk-dots">
            {slides.map((slide, i) => <button key={slide.key} type="button" aria-label={`${i + 1}-taklif: ${slide.title}`} aria-current={i === current || undefined} onClick={() => setIndex(i)}><i /></button>)}
          </div>
          <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Aylantirish" : "To‘xtatib turish"}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
          <button type="button" onClick={() => turn(1)} aria-label="Keyingi"><ArrowRight size={17} /></button>
        </div>
      )}
    </section>
  );
}
