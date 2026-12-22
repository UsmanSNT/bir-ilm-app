"use client";

/** Do'kon sozlamalari → «Market banneri»: rasm, matn, ko'rinish va kitoblar; saqlashdan oldin jonli ko'rinishi bilan. */
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteBanner, fetchMyBanners, notifyStoreChanged, saveBanner, uploadBannerImage, useStoreBooks } from "@/lib/api/store-client";
import { IMAGE_SIDES, shrinkImage } from "@/lib/shrink-image";
import { useAdminShop } from "@/lib/api/admin-shop";
import { BANNER_LAYOUT_LABELS, BANNER_LAYOUTS, BANNER_LIMITS, type BannerInput, type BannerLayout, type ShopBanner, type StoreBook } from "@/shared/contract";
import { SlideView } from "./store-carousel";
import { Card, Label, Loading, Segmented, SwitchRow } from "./store-kit";
import { BookCover } from "./store-ui";

const EMPTY: BannerInput = { title: "", text: "", layout: "books", bookIds: [], active: true };
const LAYOUT_OPTIONS = BANNER_LAYOUTS.map((id) => [id, BANNER_LAYOUT_LABELS[id]] as const);
const nothing = () => undefined;

export default function BannerSettings() {
  const shopId = useAdminShop();
  const store = useStoreBooks();
  const books = useMemo(() => store.items.filter((b) => b.shopId === shopId), [store.items, shopId]);
  const [items, setItems] = useState<ShopBanner[] | null>(null);
  const [editing, setEditing] = useState<ShopBanner | "new" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetchMyBanners().then((list) => { if (alive) setItems(list); }).catch((e: Error) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, []);

  const changed = (list: ShopBanner[]) => { setItems(list); notifyStoreChanged(); };
  async function remove(banner: ShopBanner) {
    if (!window.confirm(`«${banner.title}» banneri o‘chirilsinmi?`)) return;
    try {
      changed(await deleteBanner(banner.id));
      setEditing(null);
      toast.success("Banner o‘chirildi");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "O‘chirilmadi.");
    }
  }

  return (
    <>
      <Label>Market banneri</Label>
      <p className="sd-muted mk-help">Market sahifasining tepasida aylanib turadi. O‘z rasmingiz va kitoblaringizni qo‘ying ({BANNER_LIMITS.perShop} tagacha).</p>
      {error ? <p className="sd-error" role="alert">{error}</p> : items === null ? <Loading /> : (
        <div className="mk-admin">
          {items.map((banner) => editing !== "new" && editing?.id === banner.id ? (
            <BannerForm key={banner.id} banner={banner} books={books} onCancel={() => setEditing(null)} onSaved={(list) => { changed(list); setEditing(null); }} />
          ) : (
            <div key={banner.id} className="mk-admin-row">
              <Preview input={banner} image={banner.imageUrl} color={banner.color} shopName={banner.shopName} books={books} />
              <div>
                <strong>{banner.title}</strong>
                <span className="sd-muted">{BANNER_LAYOUT_LABELS[banner.layout]} · {banner.active ? "Ko‘rinadi" : "Yashirilgan"}</span>
                <div className="sm-mine-actions">
                  <button type="button" className="sd-btn is-ghost is-small" onClick={() => setEditing(banner)}><Pencil size={14} aria-hidden="true" />Tahrirlash</button>
                  <button type="button" className="sd-btn is-ghost is-danger is-small" onClick={() => void remove(banner)}><Trash2 size={14} aria-hidden="true" />O‘chirish</button>
                </div>
              </div>
            </div>
          ))}
          {editing === "new"
            ? <BannerForm banner={null} books={books} onCancel={() => setEditing(null)} onSaved={(list) => { changed(list); setEditing(null); }} />
            : items.length < BANNER_LIMITS.perShop && <button type="button" className="sd-btn is-ghost" onClick={() => setEditing("new")}><Plus size={16} aria-hidden="true" />Banner qo‘shish</button>}
        </div>
      )}
    </>
  );
}

function Preview({ input, image, color, shopName, books }: { input: BannerInput; image: string | null; color: string; shopName: string; books: StoreBook[] }) {
  const slide = {
    key: "preview", title: input.title || "Sarlavha", text: input.text, layout: input.layout, image, color, shopName,
    books: input.bookIds.flatMap((id) => books.find((b) => b.id === id) ?? []),
    action: { label: "Do‘konga o‘tish", run: nothing },
  };
  return <div className="mk-preview" aria-hidden="true" inert><SlideView slide={slide} onOpen={nothing} preview /></div>;
}

function BannerForm({ banner, books, onCancel, onSaved }: { banner: ShopBanner | null; books: StoreBook[]; onCancel: () => void; onSaved: (items: ShopBanner[]) => void }) {
  const [form, setForm] = useState<BannerInput>(banner ? { title: banner.title, text: banner.text, layout: banner.layout, bookIds: banner.bookIds, active: banner.active } : EMPTY);
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Banner yaratilib, rasmi yuklanmay qolsa: qayta urinishda ikkinchi banner paydo bo'lmasin.
  const savedId = useRef<number | null>(banner?.id ?? null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);
  const max = form.layout === "spotlight" ? 1 : BANNER_LIMITS.books;
  const set = (patch: Partial<BannerInput>) => setForm((f) => ({ ...f, ...patch }));
  const toggle = (id: string) => set({
    bookIds: form.bookIds.includes(id) ? form.bookIds.filter((x) => x !== id) : max === 1 ? [id] : [...form.bookIds, id].slice(0, max),
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const saved = await saveBanner(savedId.current, { ...form, bookIds: form.layout === "image" ? [] : form.bookIds.slice(0, max) });
      savedId.current = saved.id;
      onSaved(picked ? await uploadBannerImage(saved.id, await shrinkImage(picked.file, IMAGE_SIDES.banner)) : saved.items);
      toast.success("Banner saqlandi");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="sd-pad" label={banner ? "Bannerni tahrirlash" : "Yangi banner"}>
      <form className="mk-form" onSubmit={(e) => void submit(e)}>
        <Preview input={form} image={picked?.url ?? banner?.imageUrl ?? null} color={banner?.color ?? books[0]?.color ?? "#143737"} shopName={banner?.shopName ?? books[0]?.shopName ?? ""} books={books} />
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setPicked({ file: f, url: URL.createObjectURL(f) }); e.target.value = ""; }} />
        <button type="button" className="sd-btn is-ghost" onClick={() => file.current?.click()}><ImagePlus size={17} aria-hidden="true" />{picked || banner?.imageUrl ? "Rasmni almashtirish" : "Fon rasmini tanlash"}</button>
        <p className="sd-muted">Yotiq rasm yaxshi chiqadi, masalan 1920×640. Matn chap tomonda turadi.</p>
        <div className="sd-field"><label htmlFor="bn-title">Sarlavha</label><input id="bn-title" required minLength={2} maxLength={BANNER_LIMITS.title} value={form.title} onChange={(e) => set({ title: e.target.value })} /></div>
        <div className="sd-field"><label htmlFor="bn-text">Qisqa matn</label><textarea id="bn-text" rows={2} maxLength={BANNER_LIMITS.text} value={form.text} onChange={(e) => set({ text: e.target.value })} /></div>
        <Segmented<BannerLayout> label="Ko‘rinishi" value={form.layout} options={LAYOUT_OPTIONS} onChange={(layout) => set({ layout })} />
        {form.layout !== "image" && (books.length ? (
          <div className="mk-pick" role="group" aria-label="Bannerdagi kitoblar">
            {books.map((b) => {
              const on = form.bookIds.slice(0, max).includes(b.id);
              return <button key={b.id} type="button" aria-pressed={on} disabled={!on && max > 1 && form.bookIds.length >= max} onClick={() => toggle(b.id)}><BookCover book={b} size="sm" /><span>{b.title}</span></button>;
            })}
          </div>
        ) : <p className="sd-muted">Sotuvda kitob yo‘q. Avval kitob qo‘shing yoki «Faqat rasm»ni tanlang.</p>)}
        <SwitchRow title="Marketda ko‘rsatish" checked={form.active} onChange={(active) => set({ active })} />
        <div className="sm-mine-actions">
          <button type="button" className="sd-btn is-ghost" onClick={onCancel} disabled={busy}>Bekor qilish</button>
          <button type="submit" className="sd-btn is-primary" disabled={busy}>{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
        </div>
      </form>
    </Card>
  );
}
