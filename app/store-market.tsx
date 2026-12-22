"use client";

/**
 * Kitob bozori (ko'p do'konli): bosh sahifa bloklari (hero, janrlar, Top kitoblar, do'konlar), do'konlar ro'yxati,
 * do'kon vitrinasi, «Do‘konim» (do'kon ochish, boshqarish) va Bir Ilm admini uchun do'kon arizalari.
 * Maket: BirIlm — Kitob bozori (desktop + mobil). Narxlar Koreya wonida (₩).
 */
import { FormEvent, useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Atom, BadgePercent, BookOpen, Check, Feather, Heart, Landmark, Leaf,
  MessageCircle, MessagesSquare, Package, Pause, Play, Settings2, Sparkles, Star, Store, Truck,
} from "lucide-react";
import { toast } from "sonner";
import {
  createShop, fetchAllShops, setShopStatus, updateMyShop, useShop, notifyStoreChanged,
} from "@/lib/api/store-client";
import {
  formatPrice, SHOP_STATUS_LABELS, type MyShop, type ShopDetail, type ShopStatus, type ShopSummary, type StoreBook, type StoreMe,
} from "@/shared/contract";
import { BookCover } from "./store-ui";
import { BookTile } from "./store-shop";
import { Card, Empty, Label, Loading, TopBar } from "./store-kit";

type Open = (book: StoreBook) => void;

/** Do'kon belgisi: logotip yoki nomining birinchi harfi do'kon rangida. */
export function ShopMark({ shop, size = 48 }: { shop: Pick<ShopSummary, "name" | "color" | "logoUrl">; size?: number }) {
  return shop.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- kichik logotip, Workers'da rasm optimizatori yo'q
    <img className="sm-mark" src={shop.logoUrl} alt="" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className="sm-mark" aria-hidden="true" style={{ width: size, height: size, "--shop": shop.color } as CSSProperties}>
      {shop.name.trim().charAt(0).toLocaleUpperCase()}
    </span>
  );
}

/** Bo'lim sarlavhasi: chapda nom, o'ngda «Barchasi ↗». */
export function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="sm-head">
      <h2>{title}</h2>
      {action && onAction && <button type="button" className="sm-link" onClick={onAction}>{action}<ArrowUpRight size={17} aria-hidden="true" /></button>}
    </div>
  );
}

// ── Bosh sahifa bloklari ────────────────────────────────────────────

/** Hero: «Hafta tanlovi» — chapda chaqiriq, o'ngda ark ichida uchta muqova va karusel yozuvi. */
export function MarketHero({ picks, onOpen, onCatalog, onShops }: { picks: StoreBook[]; onOpen: Open; onCatalog: () => void; onShops: () => void }) {
  const [slide, setSlide] = useState(0);
  const count = picks.length;
  const at = (n: number) => picks[((slide + n) % count + count) % count];
  const current = count ? at(0) : null;
  const turn = (n: number) => setSlide((s) => (s + n + count) % count);
  return (
    <section className="sm-hero" aria-label="Hafta tanlovi">
      <div className="sm-hero-copy">
        <span className="sm-kicker">Hafta tanlovi</span>
        <h1>Keyingi sevimli <em>kitobingizni toping.</em></h1>
        <p>O‘zbek va jahon adabiyotidan tanlang. Kitobxonlar fikrini o‘qing va do‘konlardan buyurtma bering.</p>
        <div className="sm-hero-actions">
          <button type="button" className="sd-btn is-primary" onClick={onCatalog}>Marketga o‘tish<ArrowRight size={17} aria-hidden="true" /></button>
          <button type="button" className="sd-btn is-ghost" onClick={onShops}><Store size={17} aria-hidden="true" />Do‘konlar</button>
        </div>
      </div>
      {current && (
        <div className="sm-hero-display">
          <div className="sm-arch" aria-hidden="true" />
          {count > 2 && <button type="button" className="sm-mock is-left" tabIndex={-1} aria-hidden="true" onClick={() => onOpen(at(-1))}><BookCover book={at(-1)} /></button>}
          {count > 1 && <button type="button" className="sm-mock is-right" tabIndex={-1} aria-hidden="true" onClick={() => onOpen(at(1))}><BookCover book={at(1)} /></button>}
          <button type="button" className="sm-mock is-center" onClick={() => onOpen(current)} aria-label={`${current.title} haqida`}><BookCover book={current} /></button>
          <div className="sm-caption">
            {count > 1 && <button type="button" className="sm-round" onClick={() => turn(-1)} aria-label="Oldingi kitob"><ArrowLeft size={17} /></button>}
            <button type="button" className="sm-caption-info" onClick={() => onOpen(current)} aria-live="polite">
              <strong>{current.title}</strong><small>{current.author}</small>
            </button>
            {count > 1 && <button type="button" className="sm-round" onClick={() => turn(1)} aria-label="Keyingi kitob"><ArrowRight size={17} /></button>}
          </div>
        </div>
      )}
    </section>
  );
}

/** Mobil maketdagi ikki tezkor karta: Chegirmalar va Do'konlar. */
export function QuickCards({ shops, onSale, onShops }: { shops: number; onSale: () => void; onShops: () => void }) {
  return (
    <div className="sm-quick">
      <button type="button" className="is-sale" onClick={onSale}><BadgePercent size={26} aria-hidden="true" /><span><strong>Chegirmalar</strong><small>Arzonlashgan kitoblar</small></span><ArrowUpRight size={16} aria-hidden="true" /></button>
      <button type="button" className="is-shops" onClick={onShops}><Store size={26} aria-hidden="true" /><span><strong>Do‘konlar</strong><small>{shops} ta do‘kon</small></span><ArrowUpRight size={16} aria-hidden="true" /></button>
    </div>
  );
}

const CATEGORY_ICONS: [RegExp, typeof BookOpen][] = [
  [/badiiy|roman|hikoya|adabiyot|she.?r/i, Feather],
  [/rivoj|psixolog|biznes|odat|motiv/i, Leaf],
  [/tarix|siyos|biograf/i, Landmark],
  [/ilm|fan|kosmos|fizika|texno/i, Atom],
  [/to.?plam|seriya/i, Package],
  [/din|islom|ma.?naviy/i, BookOpen],
];
const iconOf = (name: string) => CATEGORY_ICONS.find(([re]) => re.test(name))?.[1] ?? BookOpen;

/** Market janrlari: har janr kartasida ikonka, kitoblar soni va shu janrdan ikki muqova. */
export function CategoryCards({ books, onPick }: { books: StoreBook[]; onPick: (name: string) => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, StoreBook[]>();
    for (const b of books) if (b.category) map.set(b.category, [...(map.get(b.category) ?? []), b]);
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [books]);
  if (!groups.length) return null;
  return (
    <section className="sd-section">
      <SectionHead title="Janrlar" />
      <div className="mk-cats">
        {groups.map(([name, own]) => {
          const Icon = iconOf(name);
          return (
            <button key={name} type="button" onClick={() => onPick(name)} style={{ "--tint": own[0].color } as CSSProperties}>
              <span className="mk-cat-text"><Icon size={20} aria-hidden="true" /><strong>{name}</strong><small>{own.length} ta kitob</small></span>
              <span className="mk-cat-covers" aria-hidden="true">{own.slice(0, 2).map((b) => <BookCover key={b.id} book={b} />)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Bosh sahifadan Marketga kirish. */
export function MarketDoor({ books, shops, onOpen }: { books: StoreBook[]; shops: number; onOpen: () => void }) {
  return (
    <button type="button" className="mk-door" onClick={onOpen}>
      <span className="mk-door-covers" aria-hidden="true">{books.slice(0, 4).map((b) => <BookCover key={b.id} book={b} />)}</span>
      <span className="mk-door-text"><strong>Marketga kirish</strong><small>{books.length} ta kitob, {shops} ta do‘kon, janrlar va chegirmalar</small></span>
      <ArrowRight size={22} aria-hidden="true" />
    </button>
  );
}

/** Kitoblar to'ri; `tag` — har kartadagi yorliq («Top 1», «Yangi»). */
export function BookGrid({ books, tag, onOpen, onAdd }: { books: StoreBook[]; tag?: (index: number) => string; onOpen: Open; onAdd: Open }) {
  return (
    <div className="sd-grid sm-grid">
      {books.map((b, i) => <BookTile key={b.id} book={b} tag={tag?.(i)} onOpen={() => onOpen(b)} onAdd={() => onAdd(b)} />)}
    </div>
  );
}

/** Yashil tasma: do'konlar, kitobxonlar fikri, shaxsiy javon. */
export function ExtrasBand({ onShops, onReviews, onShelf }: { onShops: () => void; onReviews: () => void; onShelf: () => void }) {
  return (
    <div className="sm-extras">
      <button type="button" onClick={onShops}><Store size={26} aria-hidden="true" /><span>Kitob do‘konlari<small>Do‘konlar vitrinasini ko‘ring</small></span></button>
      <button type="button" onClick={onReviews}><MessagesSquare size={26} aria-hidden="true" /><span>Kitobxonlar fikri<small>Eng ko‘p baholangan kitoblar</small></span></button>
      <button type="button" onClick={onShelf}><Heart size={26} aria-hidden="true" /><span>Shaxsiy javon<small>Yoqtirgan kitoblaringizni saqlang</small></span></button>
    </div>
  );
}

/** Do'kon kartalari to'ri. */
export function ShopCards({ shops, onShop }: { shops: ShopSummary[]; onShop: (shop: ShopSummary) => void }) {
  return (
    <div className="sm-shops">
      {shops.map((shop) => (
        <button key={shop.id} type="button" className="sm-shop" onClick={() => onShop(shop)}>
          <ShopMark shop={shop} />
          <span>
            <strong>{shop.name}</strong>
            <small>{shop.books} ta mahsulot{shop.rating > 0 ? ` · ★ ${shop.rating.toFixed(1)}` : ""}</small>
          </span>
          <ArrowUpRight size={20} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** «Bozor» pastidagi banner: AI maslahatchi. */
export function CommunityBanner({ onAi }: { onAi: () => void }) {
  return (
    <div className="sm-banner">
      <div><h2>Qaysi kitobni o‘qishni bilmayapsizmi?</h2><p>AI maslahatchi didingizga mos kitob topadi, kerak bo‘lsa do‘kon operatoriga ulaydi.</p></div>
      <button type="button" className="sd-btn is-primary" onClick={onAi}><Sparkles size={17} aria-hidden="true" />Maslahat olish</button>
    </div>
  );
}

// ── Do'konlar ───────────────────────────────────────────────────────

export function ShopsScreen({ shops, loading, onBack, onShop, onMine }: {
  shops: ShopSummary[]; loading: boolean; onBack: () => void; onShop: (shop: ShopSummary) => void; onMine: () => void;
}) {
  return (
    <>
      <TopBar onBack={onBack} title="Do‘konlar" sub={shops.length ? `${shops.length} ta do‘kon` : undefined}
        right={<button type="button" className="sm-link" onClick={onMine}>Do‘konim<ArrowUpRight size={16} aria-hidden="true" /></button>} />
      {loading ? <Loading /> : shops.length ? <ShopCards shops={shops} onShop={onShop} /> : (
        <Empty icon={Store} title="Hozircha do‘kon yo‘q" text="O‘z do‘koningizni ochib, kitob sotishni boshlang." action={<button type="button" className="sd-btn is-primary" onClick={onMine}>Do‘kon ochish</button>} />
      )}
    </>
  );
}

/** Do'kon vitrinasi: belgisi, tavsifi, yetkazish shartlari, operator bilan chat va kitoblari. */
export function ShopScreen({ slug, books, onBack, onOpen, onAdd, onChat }: {
  slug: string; books: StoreBook[]; onBack: () => void; onOpen: Open; onAdd: Open; onChat: (shop: ShopDetail) => void;
}) {
  const { shop, error } = useShop(slug);
  const own = useMemo(() => (shop ? books.filter((b) => b.shopId === shop.id) : []), [books, shop]);
  if (error) return <><TopBar onBack={onBack} title="Do‘kon" /><Empty icon={Store} title="Do‘kon topilmadi" text={error} /></>;
  if (!shop) return <><TopBar onBack={onBack} title="Do‘kon" /><Loading /></>;
  const delivery = shop.freeDeliveryFrom > 0
    ? `${formatPrice(shop.freeDeliveryFrom)} dan bepul yetkazish`
    : shop.deliveryFee > 0 ? `Yetkazish ${formatPrice(shop.deliveryFee)}` : "Yetkazish bepul";
  return (
    <>
      <TopBar onBack={onBack} title={shop.name} sub={`${shop.books} ta mahsulot`} />
      <section className="sm-shop-hero" style={{ "--shop": shop.color } as CSSProperties}>
        <ShopMark shop={shop} size={64} />
        <div>
          <h1>{shop.name}</h1>
          {shop.tagline && <p>{shop.tagline}</p>}
          <div className="sm-shop-facts">
            {shop.rating > 0 && <span><Star size={14} fill="currentColor" aria-hidden="true" />{shop.rating.toFixed(1)}</span>}
            <span><Truck size={14} aria-hidden="true" />{delivery}{shop.deliveryDays ? ` · ${shop.deliveryDays}` : ""}</span>
            {shop.pickupEnabled && <span><Store size={14} aria-hidden="true" />Olib ketish mumkin</span>}
            {shop.status !== "active" && <span className="is-warn">{SHOP_STATUS_LABELS[shop.status]}</span>}
          </div>
        </div>
        <button type="button" className="sd-btn is-ghost" onClick={() => onChat(shop)}>
          <MessageCircle size={17} aria-hidden="true" />{shop.open ? "Operatorga yozish" : "Savol qoldirish"}
        </button>
      </section>
      {shop.description && <p className="sm-shop-about">{shop.description}</p>}
      {own.length ? <BookGrid books={own} onOpen={onOpen} onAdd={onAdd} /> : <Empty icon={BookOpen} title="Vitrina hozircha bo‘sh" text="Do‘kon kitob qo‘shgach shu yerda chiqadi." />}
    </>
  );
}

// ── Do'konim ────────────────────────────────────────────────────────

const ROLE_LABELS: Record<string, string> = { owner: "Egasi", manager: "Menejer", operator: "Operator" };

/** Lotincha manzil (slug) nomdan: «Hilol Nashr» → «hilol-nashr». */
const slugify = (name: string) => name.toLocaleLowerCase()
  .replace(/[‘’ʻʼ'`]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

/**
 * «Do‘konim»: foydalanuvchi xodimi bo'lgan do'konlar (boshqarishga o'tish, ma'lumotini tahrirlash)
 * va yangi do'kon ochish arizasi (Bir Ilm admini tasdiqlagach vitrinada chiqadi).
 */
export function MyShopsScreen({ me, signedIn, onLogin, onBack, onManage, onOpenShop, onChanged }: {
  me: StoreMe | null; signedIn: boolean; onLogin: () => void; onBack: () => void;
  onManage: (shop: MyShop) => void; onOpenShop: (slug: string) => void; onChanged: () => void;
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  if (!signedIn) {
    return <><TopBar onBack={onBack} title="Do‘konim" /><Empty icon={Store} title="Do‘kon ochish uchun kiring" text="Kitob bozorida o‘z do‘koningizni ochib, kitob sotishingiz mumkin." action={<button type="button" className="sd-btn is-primary" onClick={onLogin}>Kirish</button>} /></>;
  }
  if (!me) return <><TopBar onBack={onBack} title="Do‘konim" /><Loading /></>;
  const shops = me.shops;
  return (
    <>
      <TopBar onBack={onBack} title="Do‘konim" sub={shops.length ? `${shops.length} ta do‘kon` : "Kitob bozorida soting"} />
      <div className="sd-stack">
        {shops.map((shop) => (
          <Card key={shop.id} className="sm-mine">
            <div className="sm-mine-top">
              <ShopMark shop={{ name: shop.name, color: "#123e32", logoUrl: null }} size={44} />
              <span><strong>{shop.name}</strong><small>{ROLE_LABELS[shop.role] ?? shop.role} · <StatusText status={shop.status} /></small></span>
            </div>
            {shop.status === "pending" && <p className="sd-hint">Ariza ko‘rib chiqilmoqda. Shu orada kitob qo‘shib, sozlamalarni to‘ldirib qo‘yishingiz mumkin — tasdiqlangach vitrinada chiqadi.</p>}
            <div className="sm-mine-actions">
              <button type="button" className="sd-btn is-primary" onClick={() => onManage(shop)}><Settings2 size={16} aria-hidden="true" />Boshqarish</button>
              {shop.status === "active" && <button type="button" className="sd-btn is-ghost" onClick={() => onOpenShop(shop.slug)}><Store size={16} aria-hidden="true" />Vitrina</button>}
              {shop.role === "owner" && <button type="button" className="sd-btn is-ghost" aria-expanded={editing === shop.id} onClick={() => setEditing(editing === shop.id ? null : shop.id)}>Ma’lumotlar</button>}
            </div>
            {editing === shop.id && <ShopInfoForm shopId={shop.id} slug={shop.slug} onDone={() => { setEditing(null); onChanged(); }} />}
          </Card>
        ))}
        {creating ? (
          <CreateShopForm onCancel={() => setCreating(false)} onCreated={() => { setCreating(false); onChanged(); }} />
        ) : (
          <button type="button" className="sd-btn is-primary is-block" onClick={() => setCreating(true)}><Store size={17} aria-hidden="true" />Yangi do‘kon ochish</button>
        )}
      </div>
    </>
  );
}

function StatusText({ status }: { status: ShopStatus }) {
  return <span className={`sm-status is-${status}`}>{SHOP_STATUS_LABELS[status]}</span>;
}

type ShopForm = { name: string; slug: string; tagline: string; description: string; color: string };

function ShopFields({ form, set, withSlug }: { form: ShopForm; set: (key: keyof ShopForm, value: string) => void; withSlug: boolean }) {
  return (
    <>
      <div className="sd-field"><label htmlFor="shop-name">Do‘kon nomi</label><input id="shop-name" required minLength={2} maxLength={48} value={form.name} onChange={(e) => set("name", e.target.value)} /></div>
      {withSlug && (
        <div className="sd-field">
          <label htmlFor="shop-slug">Manzil (lotin harf, raqam, chiziqcha)</label>
          <input id="shop-slug" required minLength={3} maxLength={40} pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]" value={form.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
        </div>
      )}
      <div className="sd-field"><label htmlFor="shop-tagline">Qisqa shior</label><input id="shop-tagline" maxLength={80} value={form.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder="Masalan: Klassik va zamonaviy adabiyot" /></div>
      <div className="sd-field"><label htmlFor="shop-about">Do‘kon haqida</label><textarea id="shop-about" rows={3} maxLength={1200} value={form.description} onChange={(e) => set("description", e.target.value)} /></div>
      <div className="sd-field sm-color"><label htmlFor="shop-color">Rang</label><input id="shop-color" type="color" value={form.color} onChange={(e) => set("color", e.target.value)} /></div>
    </>
  );
}

function CreateShopForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: () => void }) {
  const [form, setForm] = useState<ShopForm>({ name: "", slug: "", tagline: "", description: "", color: "#123e32" });
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof ShopForm, value: string) => {
    if (key === "slug") setSlugTouched(true);
    setForm((f) => ({ ...f, [key]: value, ...(key === "name" && !slugTouched ? { slug: slugify(value) } : {}) }));
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await createShop({ ...form, name: form.name.trim(), tagline: form.tagline.trim(), description: form.description.trim() });
      toast.success("Ariza yuborildi — Bir Ilm tasdiqlagach do‘kon vitrinada chiqadi");
      notifyStoreChanged();
      onCreated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Do‘kon ochilmadi.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="sd-pad" label="Yangi do‘kon">
      <form className="sd-stack" onSubmit={(e) => void submit(e)}>
        <Label>Yangi do‘kon</Label>
        <ShopFields form={form} set={set} withSlug />
        <p className="sd-hint">Narxlar Koreya wonida (₩). Ariza Bir Ilm jamoasi tomonidan ko‘rib chiqiladi.</p>
        <div className="sm-mine-actions">
          <button type="button" className="sd-btn is-ghost" onClick={onCancel} disabled={busy}>Bekor qilish</button>
          <button type="submit" className="sd-btn is-primary" disabled={busy}>{busy ? "Yuborilmoqda…" : "Ariza yuborish"}</button>
        </div>
      </form>
    </Card>
  );
}

/** Do'kon egasi: nom, shior, tavsif va rangni tahrirlash. */
function ShopInfoForm({ shopId, slug, onDone }: { shopId: string; slug: string; onDone: () => void }) {
  const { shop } = useShop(slug);
  return shop ? <ShopInfoFields shopId={shopId} shop={shop} onDone={onDone} /> : <Loading />;
}

function ShopInfoFields({ shopId, shop, onDone }: { shopId: string; shop: ShopDetail; onDone: () => void }) {
  const [form, setForm] = useState<ShopForm>({ name: shop.name, slug: shop.slug, tagline: shop.tagline, description: shop.description, color: shop.color });
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await updateMyShop({ name: form.name.trim(), tagline: form.tagline.trim(), description: form.description.trim(), color: form.color }, shopId);
      toast.success("Do‘kon ma’lumotlari saqlandi");
      notifyStoreChanged();
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="sd-stack sm-info" onSubmit={(e) => void submit(e)}>
      <ShopFields form={form} set={(key, value) => setForm((f) => ({ ...f, [key]: value }))} withSlug={false} />
      <button type="submit" className="sd-btn is-primary" disabled={busy}>{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
    </form>
  );
}

/** Xodim bir nechta do'konda ishlasa: boshqaruv qaysi do'kon uchun ekanini tanlash. */
export function ShopSwitcher({ me, current, onChange }: { me: StoreMe; current: string; onChange: (shopId: string) => void }) {
  if (me.shops.length < 2) return null;
  return (
    <label className="sm-switch">
      <Store size={16} aria-hidden="true" />
      <span className="sr-only">Boshqarilayotgan do‘kon</span>
      <select value={current} onChange={(e) => onChange(e.target.value)}>
        {me.shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}{shop.status !== "active" ? ` (${SHOP_STATUS_LABELS[shop.status]})` : ""}</option>)}
      </select>
    </label>
  );
}

// ── Bir Ilm admini: do'kon arizalari ────────────────────────────────

export function AdminShopsScreen({ onBack }: { onBack: () => void }) {
  const [shops, setShops] = useState<ShopSummary[] | null>(null);
  const [busy, setBusy] = useState("");
  useEffect(() => { fetchAllShops().then(setShops).catch((e: Error) => { toast.error(e.message); setShops([]); }); }, []);
  const change = async (shop: ShopSummary, status: ShopStatus) => {
    setBusy(shop.id);
    try {
      setShops(await setShopStatus(shop.id, status));
      notifyStoreChanged();
      toast.success(`«${shop.name}»: ${SHOP_STATUS_LABELS[status].toLocaleLowerCase()}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Saqlanmadi.");
    } finally {
      setBusy("");
    }
  };
  const pending = shops?.filter((s) => s.status === "pending").length ?? 0;
  return (
    <>
      <TopBar onBack={onBack} title="Do‘konlar arizalari" sub={pending ? `${pending} ta ariza kutmoqda` : "Kitob bozori do‘konlari"} />
      {shops === null ? <Loading /> : !shops.length ? <Empty icon={Store} title="Do‘kon yo‘q" /> : (
        <ul className="sd-list">
          {shops.map((shop) => (
            <li key={shop.id} className="sd-line sm-admin-shop">
              <ShopMark shop={shop} size={44} />
              <div className="sd-line-info">
                <strong>{shop.name}</strong>
                <span className="sd-muted">/{shop.slug} · {shop.books} ta mahsulot</span>
                <StatusText status={shop.status} />
              </div>
              <div className="sd-line-actions">
                {shop.status !== "active" && <button type="button" className="sd-btn is-primary" disabled={busy === shop.id} onClick={() => void change(shop, "active")}>{shop.status === "pending" ? <><Check size={15} aria-hidden="true" />Tasdiqlash</> : <><Play size={15} aria-hidden="true" />Faollashtirish</>}</button>}
                {shop.status === "active" && shop.id !== "main" && <button type="button" className="sd-btn is-ghost" disabled={busy === shop.id} onClick={() => void change(shop, "suspended")}><Pause size={15} aria-hidden="true" />To‘xtatish</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
