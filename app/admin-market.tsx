"use client";

/**
 * Market admini: tepadagi aylanuvchi joy (karusel). Do'konlar bannerlari va marketning o'z slaydlari bitta ro'yxatda —
 * tartiblash, ko'rsatish yoki yashirish, rasm, matn va kitoblarni almashtirish, yangi slayd qo'shish.
 */
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteSlide, fetchSlides, orderSlides, resetSlideImage, saveSlide, showSlide, uploadSlideImage } from "@/lib/api/admin-center-client";
import { notifyStoreChanged, useShops, useStoreBooks } from "@/lib/api/store-client";
import { IMAGE_SIDES, shrinkImage } from "@/lib/shrink-image";
import { BANNER_LAYOUT_LABELS, MARKET_CUSTOM_LIMIT, type AdminMarketSlide, type BannerInput, type MarketSlideSource, type ShopSummary, type StoreBook } from "@/shared/contract";
import { errorText } from "./admin-kit";
import { BannerForm, BannerPreview, EMPTY_BANNER } from "./store-banners";
import { DEFAULT_SLIDE_IMAGES, slideBooks } from "./store-carousel";
import { Loading } from "./store-kit";

const SOURCE_LABELS: Record<MarketSlideSource, string> = {
  shop: "Do‘kon banneri", custom: "Market slaydi", new: "Tayyor slayd: yangi kitoblar", sale: "Tayyor slayd: chegirmalar", open: "Tayyor slayd: do‘kon ochish",
};

/** Nega xaridorga ko'rinmayapti; ko'rinayotgan bo'lsa — null. */
function hiddenReason(slide: AdminMarketSlide, books: StoreBook[]): string | null {
  if (slide.source === "shop" && slide.hidden) return "Siz yashirgansiz";
  if (!slide.active) return slide.source === "shop" ? "Do‘kon o‘zi yashirgan" : "Yashirilgan";
  if (!slide.shown) return slide.source === "shop" ? "Do‘kon faol emas yoki joy yetmadi" : "Joy yetmadi: tepaga ko‘taring";
  if (slide.source === "sale" && !slideBooks("sale", slide.bookIds, books).length) return "Hozir chegirmali kitob yo‘q";
  return null;
}

export default function AdminMarket() {
  const store = useStoreBooks();
  const { shops } = useShops();
  const [items, setItems] = useState<AdminMarketSlide[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** `savedKey` — yaratilgan, lekin rasmi hali yuklanmagan slayd: qayta urinishda ikkinchisi paydo bo'lmasin. */
  const [editing, setEditing] = useState<{ slide: AdminMarketSlide | null; savedKey: string | null } | null>(null);

  useEffect(() => {
    let alive = true;
    fetchSlides().then((list) => { if (alive) setItems(list); }).catch((e: Error) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, []);

  const changed = (list: AdminMarketSlide[]) => { setItems(list); notifyStoreChanged(); };
  async function act(run: () => Promise<AdminMarketSlide[]>, done?: string) {
    setBusy(true);
    try {
      changed(await run());
      if (done) toast.success(done);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const move = (list: AdminMarketSlide[], from: number, step: number) => {
    const next = [...list];
    [next[from], next[from + step]] = [next[from + step], next[from]];
    void act(() => orderSlides(next.map((s) => s.key)));
  };
  const remove = (slide: AdminMarketSlide) => {
    if (window.confirm(`«${slide.title}» o‘chirilsinmi?${slide.source === "shop" ? " Bu do‘konning o‘z banneri — vaqtincha olish uchun «Yashirish» yetarli." : ""}`)) void act(() => deleteSlide(slide.key), "O‘chirildi");
  };
  const save = (slide: AdminMarketSlide | null, savedKey: string | null) => async (input: BannerInput, file: File | null, shopId: string | null) => {
    const saved = await saveSlide(savedKey, { ...input, shopId });
    setEditing({ slide, savedKey: saved.key });
    changed(file ? await uploadSlideImage(saved.key, await shrinkImage(file, IMAGE_SIDES.banner)) : saved.items);
    setEditing(null);
  };

  if (error) return <p className="sd-error" role="alert">{error}</p>;
  if (!items) return <Loading />;
  const customs = items.filter((s) => s.source === "custom").length;
  const visible = items.filter((s) => !hiddenReason(s, store.items)).length;
  return (
    <>
      <p className="sd-muted mk-help">Marketning tepasida shu tartibda aylanadi: hozir {visible} ta slayd ko‘rinmoqda. Do‘konlar bannerlari ham shu yerda — tartibini o‘zgartiring, yashiring yoki rasmini almashtiring.</p>
      {editing && !editing.slide
        ? <SlideForm slide={null} books={store.items} shops={shops} onCancel={() => setEditing(null)} onSave={save(null, editing.savedKey)} />
        : <button type="button" className="sd-btn is-primary mk-add" disabled={customs >= MARKET_CUSTOM_LIMIT} onClick={() => setEditing({ slide: null, savedKey: null })}><Plus size={16} aria-hidden="true" />{customs >= MARKET_CUSTOM_LIMIT ? `Ko‘pi bilan ${MARKET_CUSTOM_LIMIT} ta slayd` : "Yangi slayd qo‘shish"}</button>}
      <ol className="mk-admin mk-order">
        {items.map((slide, i) => {
          if (editing?.slide?.key === slide.key) {
            return <li key={slide.key}><SlideForm slide={slide} books={store.items} shops={shops} onCancel={() => setEditing(null)} onSave={save(slide, slide.key)} /></li>;
          }
          const reason = hiddenReason(slide, store.items);
          const on = slide.source === "shop" ? !slide.hidden : slide.active;
          return (
            <li key={slide.key} className={`mk-admin-row${reason ? " is-off" : ""}`}>
              <BannerPreview input={slide} image={slide.imageUrl ?? DEFAULT_SLIDE_IMAGES[slide.source] ?? null} color={slide.color} shopName={slide.shopName} books={slideBooks(slide.source, slide.bookIds, store.items)} />
              <div>
                <strong>{i + 1}. {slide.title}</strong>
                <span className="sd-muted">{SOURCE_LABELS[slide.source]}{slide.shopName ? ` · ${slide.shopName}` : ""} · {BANNER_LAYOUT_LABELS[slide.layout]}</span>
                <span className={`mk-state${reason ? "" : " is-on"}`}>{reason ?? "Marketda ko‘rinmoqda"}</span>
                <div className="sm-mine-actions">
                  <button type="button" className="sd-btn is-ghost is-small" disabled={busy || i === 0} onClick={() => move(items, i, -1)} aria-label={`«${slide.title}»ni oldinga surish`}><ArrowUp size={15} aria-hidden="true" /></button>
                  <button type="button" className="sd-btn is-ghost is-small" disabled={busy || i === items.length - 1} onClick={() => move(items, i, 1)} aria-label={`«${slide.title}»ni orqaga surish`}><ArrowDown size={15} aria-hidden="true" /></button>
                  <button type="button" className="sd-btn is-ghost is-small" disabled={busy} onClick={() => setEditing({ slide, savedKey: slide.key })}><Pencil size={14} aria-hidden="true" />Rasm va matn</button>
                  <button type="button" className="sd-btn is-ghost is-small" disabled={busy} onClick={() => void act(() => showSlide(slide.key, !on))}>{on ? <><EyeOff size={14} aria-hidden="true" />Yashirish</> : <><Eye size={14} aria-hidden="true" />Ko‘rsatish</>}</button>
                  {slide.imageUrl && <button type="button" className="sd-btn is-ghost is-small" disabled={busy} onClick={() => void act(() => resetSlideImage(slide.key), DEFAULT_SLIDE_IMAGES[slide.source] ? "Asl rasm qaytarildi" : "Rasm olib tashlandi")}><RotateCcw size={14} aria-hidden="true" />{DEFAULT_SLIDE_IMAGES[slide.source] ? "Asl rasm" : "Rasmni olish"}</button>}
                  {(slide.source === "shop" || slide.source === "custom") && <button type="button" className="sd-btn is-ghost is-danger is-small" disabled={busy} onClick={() => remove(slide)}><Trash2 size={14} aria-hidden="true" />O‘chirish</button>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function SlideForm({ slide, books, shops, onCancel, onSave }: {
  slide: AdminMarketSlide | null; books: StoreBook[]; shops: ShopSummary[]; onCancel: () => void;
  onSave: (input: BannerInput, file: File | null, shopId: string | null) => Promise<void>;
}) {
  const [shopId, setShopId] = useState(slide?.shopId ?? "");
  const source = slide?.source ?? "custom";
  // Do'kon banneriga faqat o'sha do'kon kitoblari; market slaydiga — hamma do'konlarniki.
  const pool = source === "shop" ? books.filter((b) => b.shopId === slide?.shopId) : books;
  const linked = shops.find((s) => s.id === shopId);
  return (
    <BannerForm
      label={slide ? "Slaydni tahrirlash" : "Yangi slayd"}
      initial={slide ?? EMPTY_BANNER}
      image={slide?.imageUrl ?? DEFAULT_SLIDE_IMAGES[source] ?? null}
      color={linked?.color ?? slide?.color}
      shopName={source === "shop" ? slide?.shopName : linked?.name}
      books={pool}
      autoBooks={source === "new" || source === "sale" ? slideBooks(source, [], books) : undefined}
      onCancel={onCancel}
      onSave={(input, file) => onSave(input, file, shopId || null)}
    >
      {source === "custom" && (
        <div className="sd-field">
          <label htmlFor="bn-shop">Tugma qayerga olib boradi</label>
          <select id="bn-shop" value={shopId} onChange={(e) => setShopId(e.target.value)}>
            <option value="">Tanlangan kitobga (kitobsiz bo‘lsa — do‘konlar ro‘yxatiga)</option>
            {shops.map((s) => <option key={s.id} value={s.id}>{s.name} do‘koniga</option>)}
          </select>
        </div>
      )}
    </BannerForm>
  );
}
