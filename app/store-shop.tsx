"use client";

/** Xaridor ekranlari: Bosh sahifa, Market (bannerlar, janrlar, qidiruv va filtrlar), Javonim (saqlangan kitoblar). */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, Bell, BellOff, Bookmark, MessageCircle, Search, SlidersHorizontal, Star, Store, Truck, X } from "lucide-react";
import { formatPrice, inStock, priceOf, type ShopSummary, type StoreBook, type StorePublicSettings, type WishlistItem } from "@/shared/contract";
import { pickShelfBooks } from "@/lib/store-shelf";
import { availableFirst } from "@/lib/store-related";
import { BookCover } from "./store-ui";
import { SpineShelf } from "./store-shelf";
import { MarketCarousel, type Slide } from "./store-carousel";
import { BookGrid, CategoryCards, CommunityBanner, ExtrasBand, MarketDoor, MarketHero, QuickCards, SectionHead, ShopCards } from "./store-market";
import { AddToCartIcon, Chip, Empty, Loading, Price, Segmented, TopBar } from "./store-kit";

type Shop = {
  books: StoreBook[];
  onOpen: (book: StoreBook) => void;
  onAdd: (book: StoreBook) => void;
};

/** Do'kon shartlari: yetkazish narxi, bepul chegara va muddati. */
export function TermsStrip({ settings }: { settings: StorePublicSettings | null }) {
  if (!settings) return null;
  const delivery = settings.freeDeliveryFrom > 0
    ? `${formatPrice(settings.freeDeliveryFrom)} dan bepul yetkazish`
    : settings.deliveryFee > 0 ? `Yetkazish ${formatPrice(settings.deliveryFee)}` : "Yetkazish bepul";
  return (
    <div className="sd-terms">
      <span><Truck size={16} />{delivery}{settings.deliveryDays && <small> · {settings.deliveryDays}</small>}</span>
    </div>
  );
}

/** Kitob kartasi (to'r va lentalarda): muqova rangidagi pastel fon, burchakda chegirma yoki «Yangi» lentasi. */
export function BookTile({ book, onOpen, onAdd, ribbon, tag }: { book: StoreBook; onOpen: () => void; onAdd: () => void; ribbon?: "new"; tag?: string }) {
  const available = inStock(book);
  const onSale = book.salePrice > 0;
  const off = onSale && book.price > 0 ? Math.round((1 - book.salePrice / book.price) * 100) : 0;
  const label = tag ?? (ribbon === "new" ? "Yangi" : off > 0 ? `−${off}%` : onSale ? "Chegirma" : "");
  return (
    <article className={`sd-tile${available ? "" : " is-out"}`}>
      <div className="sd-tile-media" style={{ "--tint": book.color } as CSSProperties}>
        <button type="button" className="sd-tile-cover" onClick={onOpen} aria-label={`${book.title} haqida${available ? "" : " (tugagan)"}`}>
          <BookCover book={book} />
          {!available && <span className="sd-soldout"><b>Tugagan</b></span>}
        </button>
        {label && available && <span className={`sd-ribbon${ribbon === "new" || tag ? " is-new" : ""}`}>{label}</span>}
        {available && <button type="button" className="sd-add" onClick={onAdd} aria-label={`${book.title}ni savatga qo‘shish`}><AddToCartIcon /></button>}
      </div>
      <button type="button" className="sd-tile-title" onClick={onOpen}>{book.title}</button>
      <span className="sd-tile-author">{book.author}</span>
      {book.reviews > 0 && (
        <span className="sd-tile-rating"><Star size={13} fill="currentColor" aria-hidden="true" />{book.rating.toFixed(1)}<small> · {book.reviews} ta izoh</small></span>
      )}
      {book.shopName && <span className="sd-tile-shop"><Store size={12} aria-hidden="true" />{book.shopName}</span>}
      <span className="sd-tile-price">
        <strong className={onSale ? "is-sale" : ""}>{formatPrice(priceOf(book))}</strong>
        {onSale && <s>{formatPrice(book.price)}</s>}
      </span>
    </article>
  );
}

function Rail({ title, sub, books, onOpen, onAdd, onMore, ribbon }: Shop & { title: string; sub: string; onMore?: () => void; ribbon?: "new" }) {
  if (!books.length) return null;
  return (
    <section className="sd-section">
      <div className="sd-rail-head">
        <div><h2>{title}</h2><p>{sub}</p></div>
        {onMore && <button type="button" className="sd-more" onClick={onMore} aria-label={`${title}: hammasi`} title="Hammasi"><ArrowRight size={19} /></button>}
      </div>
      <div className="sd-rail">
        {books.map((b) => <BookTile key={b.id} book={b} ribbon={ribbon} onOpen={() => onOpen(b)} onAdd={() => onAdd(b)} />)}
      </div>
    </section>
  );
}

/** Pastga surilganda o'ng pastda chiqadigan chat tugmasi. */
function useScrolledPast(px: number): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const check = () => setPast(window.scrollY > px);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, [px]);
  return past;
}

export type CatalogPreset = { category?: string; sale?: boolean; sort?: CatalogSort; query?: string; focus?: boolean };

const byPopular = (a: StoreBook, b: StoreBook) => b.reviews - a.reviews || b.rating - a.rating;
const byNew = (a: StoreBook, b: StoreBook) => b.createdAt.localeCompare(a.createdAt);

/**
 * Bosh sahifa: hero «Hafta tanlovi», Marketga kirish, Top kitoblar, yashil tasma, do'konlar, javon va AI maslahatchi.
 * Bannerlar, janrlar, yangi va chegirmadagi kitoblar — alohida «Market» bo'limida (Catalog).
 */
export function ShopHome({ books, shops, loading, error, onRetry, onOpen, onAdd, unread, onMessages, onCatalog, onAi, onShops, onShop, onShelf }: Shop & {
  shops: ShopSummary[]; loading: boolean; error: string; onRetry: () => void;
  unread: number; onMessages: () => void;
  onCatalog: (preset: CatalogPreset) => void; onAi: () => void;
  onShops: () => void; onShop: (shop: ShopSummary) => void; onShelf: () => void;
}) {
  const popular = useMemo(() => availableFirst([...books].sort(byPopular)), [books]);
  const picks = useMemo(() => {
    const featured = popular.filter((b) => b.featured && inStock(b));
    return (featured.length >= 3 ? featured : popular).slice(0, 5);
  }, [popular]);
  const top = popular.slice(0, 5);
  const shelf = useMemo(() => pickShelfBooks(books), [books]);
  const showChat = useScrolledPast(160);

  return (
    <>
      <button type="button" className="sd-search is-button" onClick={() => onCatalog({ focus: true })}>
        <Search size={19} /><span>Kitob, muallif yoki do‘kon…</span>
      </button>

      {loading ? <Loading /> : error ? (
        <div className="sd-empty" role="alert"><p>{error}</p><button type="button" className="sd-btn is-ghost" onClick={onRetry}>Qayta urinish</button></div>
      ) : !books.length ? (
        <Empty icon={Store} title="Kitob bozori tez orada ochiladi" text="Do‘konlar kitob qo‘shgach shu yerda chiqadi." />
      ) : (
        <>
          <MarketHero picks={picks} onOpen={onOpen} onCatalog={() => onCatalog({})} onShops={onShops} />
          <QuickCards shops={shops.length} onSale={() => onCatalog({ sale: true })} onShops={onShops} />
          <MarketDoor books={popular} shops={shops.length} onOpen={() => onCatalog({})} />

          <section className="sd-section">
            <SectionHead title="Top kitoblar" action="Barchasini ko‘rish" onAction={() => onCatalog({ sort: "popular" })} />
            <BookGrid books={top} tag={(i) => `Top ${i + 1}`} onOpen={onOpen} onAdd={onAdd} />
          </section>

          <ExtrasBand onShops={onShops} onReviews={() => onCatalog({ sort: "popular" })} onShelf={onShelf} />

          {shops.length > 0 && (
            <section className="sd-section">
              <SectionHead title="Kitob do‘konlari" action="Barchasi" onAction={onShops} />
              <ShopCards shops={shops.slice(0, 6)} onShop={onShop} />
            </section>
          )}

          <SpineShelf books={shelf} onOpen={onOpen} onAdd={onAdd} />
          <CommunityBanner onAi={onAi} />
        </>
      )}
      <button
        type="button"
        className={`sd-fab${showChat ? " is-shown" : ""}`}
        onClick={onMessages}
        tabIndex={showChat ? 0 : -1}
        aria-hidden={!showChat || undefined}
        aria-label={unread ? `Xabarlar, ${unread}` : "Xabarlar"}
        title="Xabarlar"
      >
        <MessageCircle size={24} strokeWidth={2.2} />
        {unread > 0 && <b className="sd-badge">{unread > 99 ? "99+" : unread}</b>}
      </button>
    </>
  );
}

export type CatalogSort = "popular" | "new" | "cheap" | "expensive";
const SORTS: [CatalogSort, string][] = [["popular", "Mashhur"], ["new", "Yangi"], ["cheap", "Arzon"], ["expensive", "Qimmat"]];
const ALL = "";

/** Qidiruv uchun: kichik harf va o‘zbekcha tutuq belgilarining hamma ko‘rinishi bitta ' ga keltiriladi. */
const fold = (text: string) => text.toLocaleLowerCase().replace(/[‘’ʻʼ`´]/g, "'");

/**
 * Market: tepada do'konlarning aylanuvchi bannerlari, janr kartalari, yangi va chegirmadagi kitoblar, keyin hamma kitoblar.
 * Qidirilganda yoki filtr tanlanganda faqat natijalar qoladi. Tugagan kitoblar doim oxirida.
 */
export function Catalog({ books, loading, slides, onOpen, onAdd, preset }: Shop & { preset: CatalogPreset; loading: boolean; slides: Slide[] }) {
  const [query, setQuery] = useState(preset.query ?? "");
  const [category, setCategory] = useState(preset.category ?? ALL);
  const [sort, setSort] = useState<CatalogSort>(preset.sort ?? "popular");
  const [saleOnly, setSaleOnly] = useState(Boolean(preset.sale));
  const [stockOnly, setStockOnly] = useState(false);
  const [filters, setFilters] = useState(false);
  // Telefonda qidiruv maydoni faol bo'lsa sarlavha, pastki menyu va filtr tugmasi yashiriladi (CSS).
  const [searching, setSearching] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const categories = useMemo(() => [...new Set(books.map((b) => b.category).filter(Boolean))], [books]);
  const q = fold(query).trim();
  const list = useMemo(() => {
    // Har bir so'z nom, muallif, janr yoki teglarda uchrashi kerak (tartibi muhim emas).
    const words = q.split(/\s+/).filter(Boolean);
    const matches = (b: StoreBook) => {
      const text = fold(`${b.title} ${b.author} ${b.category} ${b.shopName} ${b.tags.join(" ")}`);
      return words.every((w) => text.includes(w));
    };
    const out = books.filter((b) =>
      (category === ALL || b.category === category)
      && (!saleOnly || b.salePrice > 0)
      && (!stockOnly || inStock(b))
      && (!words.length || matches(b)));
    const by: Record<CatalogSort, (a: StoreBook, b: StoreBook) => number> = {
      popular: byPopular,
      new: byNew,
      cheap: (a, b) => priceOf(a) - priceOf(b),
      expensive: (a, b) => priceOf(b) - priceOf(a),
    };
    return availableFirst(out.sort(by[sort]));
  }, [books, category, saleOnly, stockOnly, q, sort]);
  const active = Number(saleOnly) + Number(stockOnly) + Number(sort !== "popular");
  const browsing = !preset.focus && !q && category === ALL && !active;
  const fresh = useMemo(() => availableFirst([...books].sort(byNew)).slice(0, 10), [books]);
  const sale = useMemo(() => availableFirst(books.filter((b) => b.salePrice > 0)).slice(0, 10), [books]);
  const reset = () => { setQuery(""); setCategory(ALL); setSaleOnly(false); setStockOnly(false); setSort("popular"); };

  return (
    <>
      {browsing && <MarketCarousel slides={slides} onOpen={onOpen} />}
      <div className={`sd-searchrow${searching ? " is-searching" : ""}`} role="search">
        <label className="sd-search">
          <Search size={19} aria-hidden />
          <input
            ref={input}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus={preset.focus}
            aria-label="Kitob, muallif, teg yoki do‘konni izlash"
            placeholder="Kitob, muallif yoki do‘kon…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setSearching(true)}
            onBlur={() => setSearching(false)}
            // Enter yoki Esc: klaviatura yopiladi, natijalar qoladi.
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }}
          />
          {query && (
            <button type="button" className="sd-search-clear" aria-label="Tozalash" onPointerDown={(e) => e.preventDefault()} onClick={() => { setQuery(""); input.current?.focus(); }}>
              <X size={14} strokeWidth={2.6} />
            </button>
          )}
        </label>
        <button type="button" className="sd-search-cancel" onPointerDown={(e) => e.preventDefault()} onClick={() => { setQuery(""); input.current?.blur(); }}>Bekor</button>
        <button type="button" className={`sd-icon is-boxed${filters || active ? " is-on" : ""}`} aria-expanded={filters} aria-label="Filtrlar" onClick={() => setFilters((v) => !v)}>
          <SlidersHorizontal size={19} />{active > 0 && <b className="sd-badge">{active}</b>}
        </button>
      </div>
      {filters && (
        <div className="sd-filters">
          <Segmented label="Saralash" value={sort} options={SORTS} onChange={setSort} />
          <div className="sd-filter-toggles">
            <button type="button" aria-pressed={saleOnly} onClick={() => setSaleOnly((v) => !v)}>Faqat chegirmada</button>
            <button type="button" aria-pressed={stockOnly} onClick={() => setStockOnly((v) => !v)}>Faqat mavjud</button>
          </div>
        </div>
      )}
      {browsing ? <CategoryCards books={books} onPick={(name) => { setCategory(name); window.scrollTo({ top: 0 }); }} /> : categories.length > 1 && (
        <div className="sd-chips" role="group" aria-label="Janrlar">
          <button type="button" aria-pressed={category === ALL} onClick={() => setCategory(ALL)}>Barchasi</button>
          {categories.map((c) => <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}
        </div>
      )}
      {q && list.length > 0 && <p className="sd-search-count" aria-live="polite">{list.length} ta kitob topildi</p>}
      {browsing && (
        <>
          <Rail title="Yangi kitoblar" sub="Do‘konlarga endi kelganlari" books={fresh} ribbon="new" onOpen={onOpen} onAdd={onAdd} onMore={() => { setSort("new"); window.scrollTo({ top: 0 }); }} />
          <Rail title="Chegirmada" sub="Arzonlashgan kitoblar" books={sale} onOpen={onOpen} onAdd={onAdd} onMore={() => { setSaleOnly(true); window.scrollTo({ top: 0 }); }} />
          {books.length > 0 && <SectionHead title="Barcha kitoblar" />}
        </>
      )}
      {loading && !books.length ? <Loading /> : list.length ? (
        <div className="sd-grid sm-grid is-wrap">{list.map((b) => <BookTile key={b.id} book={b} onOpen={() => onOpen(b)} onAdd={() => onAdd(b)} />)}</div>
      ) : (
        <Empty icon={Search} title="Kitob topilmadi" text="Boshqa so‘z bilan izlab ko‘ring yoki filtrlarni tozalang." action={<button type="button" className="sd-btn is-ghost" onClick={reset}>Filtrlarni tozalash</button>} />
      )}
    </>
  );
}

/** Javonim: saqlangan kitoblar — narx tushgani, tugaganlar uchun «kelganda xabar ber». */
export function Shelf({ books, onOpen, onAdd, items, signedIn, onLogin, onToggle, onCatalog, onBack }: Shop & {
  items: WishlistItem[]; signedIn: boolean; onLogin: () => void; onCatalog: () => void; onBack: () => void;
  onToggle: (bookId: string, saved: boolean, notify?: boolean) => void;
}) {
  const byId = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const saved = items.flatMap((i) => { const book = byId.get(i.bookId); return book ? [{ item: i, book }] : []; });
  return (
    <>
      <TopBar onBack={onBack} title="Javonim" sub={signedIn && saved.length ? `${saved.length} ta saqlangan kitob` : "Saqlangan kitoblar"} />
      {!signedIn ? (
        <Empty icon={Bookmark} title="Javon hisobingizda saqlanadi" text="Kirgach, yoqqan kitoblarni saqlab, narxi tushganda bilib turasiz." action={<button type="button" className="sd-btn is-primary" onClick={onLogin}>Kirish</button>} />
      ) : !saved.length ? (
        <Empty icon={Bookmark} title="Javon hozircha bo‘sh" text="Kitob sahifasidagi belgini bossangiz, shu yerga tushadi." action={<button type="button" className="sd-btn is-primary" onClick={onCatalog}>Katalogga o‘tish</button>} />
      ) : (
        <ul className="sd-list">
          {saved.map(({ item, book }) => {
            const dropped = item.priceAtSave > 0 && priceOf(book) < item.priceAtSave;
            const available = inStock(book);
            return (
              <li key={book.id} className="sd-line">
                <button type="button" className="sd-line-cover" onClick={() => onOpen(book)} aria-label={`${book.title} haqida`}><BookCover book={book} size="sm" /></button>
                <div className="sd-line-info">
                  <button type="button" className="sd-line-title" onClick={() => onOpen(book)}>{book.title}</button>
                  <span className="sd-muted">{book.author}</span>
                  <Price book={book} size="sm" />
                  <div className="sd-line-tags">
                    {dropped && <Chip tone="anor">Narx tushdi: −{formatPrice(item.priceAtSave - priceOf(book))}</Chip>}
                    {!available && <Chip tone="kulrang">Tugagan</Chip>}
                  </div>
                </div>
                <div className="sd-line-actions">
                  {available
                    ? <button type="button" className="sd-add" onClick={() => onAdd(book)} aria-label={`${book.title}ni savatga qo‘shish`}><AddToCartIcon size={16} /></button>
                    : <button type="button" className={`sd-icon is-boxed${item.notify ? " is-on" : ""}`} aria-pressed={item.notify} onClick={() => onToggle(book.id, true, !item.notify)} aria-label={item.notify ? "Kelganda xabar bermaslik" : "Kelganda xabar berish"} title={item.notify ? "Xabar beriladi" : "Kelganda xabar berish"}>{item.notify ? <Bell size={18} /> : <BellOff size={18} />}</button>}
                  <button type="button" className="sd-icon" onClick={() => onToggle(book.id, false)} aria-label={`${book.title}ni javondan olish`} title="Javondan olish"><X size={18} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
