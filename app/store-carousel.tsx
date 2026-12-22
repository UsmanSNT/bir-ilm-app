"use client";

/**
 * Market tepasidagi aylanuvchi bannerlar: do'konlar o'zi qo'ygan rasm, matn va kitoblar (`shop_banners`).
 * Bannerlar kam bo'lsa, o'rnini Bozorning namuna slaydlari (public/assets/market/*.jpg) to'ldiradi.
 * Avtomatik aylanish: kursor yoki fokus ustida bo'lsa, pauza bosilsa yoki «harakatni kamaytirish» yoqilsa to'xtaydi.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Pause, Play, Store } from "lucide-react";
import { formatPrice, priceOf, type BannerLayout, type ShopBanner, type StoreBook } from "@/shared/contract";
import { availableFirst } from "@/lib/store-related";
import { BookCover } from "./store-ui";

const INTERVAL_MS = 6500;
/** Shundan kam banner bo'lsa namuna slaydlar qo'shiladi. */
const MIN_SLIDES = 3;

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

type Actions = { onShopSlug: (slug: string) => void; onSale: () => void; onNew: () => void; onOpenShop: () => void };

/** Do'kon bannerlari + yetmasa namuna slaydlar. */
export function useMarketSlides(banners: ShopBanner[], books: StoreBook[], { onShopSlug, onSale, onNew, onOpenShop }: Actions): Slide[] {
  return useMemo(() => {
    const byId = new Map(books.map((b) => [b.id, b]));
    const slides: Slide[] = banners.map((b) => ({
      key: `b${b.id}`, title: b.title, text: b.text, layout: b.layout, image: b.imageUrl, color: b.color, shopName: b.shopName,
      books: b.bookIds.flatMap((id) => byId.get(id) ?? []),
      action: { label: "Do‘konga o‘tish", run: () => onShopSlug(b.shopSlug) },
    }));
    if (slides.length >= MIN_SLIDES) return slides;
    const sale = availableFirst(books.filter((b) => b.salePrice > 0)).slice(0, 3);
    const fresh = availableFirst([...books].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    const samples: Slide[] = [
      { key: "new", title: "Javonlarga yangi kitoblar keldi", text: "Eng so‘nggi qo‘shilgan asarlarni birinchi bo‘lib ko‘ring.", layout: "books", image: "/assets/market/javon.jpg", color: "#143737", books: fresh.slice(0, 3), action: { label: "Yangi kitoblar", run: onNew } },
      ...(sale.length ? [{ key: "sale", title: "Kechki mutolaa uchun chegirmalar", text: "Arzonlashgan kitoblar tugamasidan tanlab oling.", layout: "spotlight" as const, image: "/assets/market/oqshom.jpg", color: "#1b2450", books: sale, action: { label: "Chegirmalar", run: onSale } }] : []),
      { key: "open", title: "O‘z kitob do‘koningizni oching", text: "Vitrina, buyurtma va xaridorlar bilan chat bitta joyda.", layout: "image", image: "/assets/market/kocha.jpg", color: "#7a3b22", books: [], action: { label: "Do‘kon ochish", run: onOpenShop } },
    ];
    return [...slides, ...samples.slice(0, Math.max(0, MIN_SLIDES - slides.length))];
  }, [banners, books, onShopSlug, onSale, onNew, onOpenShop]);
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
