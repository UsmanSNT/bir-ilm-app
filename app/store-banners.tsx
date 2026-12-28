"use client";

/** Do'kon sozlamalari → «Market banneri»: rasm, matn, ko'rinish va kitoblar; saqlashdan oldin jonli ko'rinishi bilan. */
import { FormEvent, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteBanner, fetchMyBanners, notifyStoreChanged, saveBanner, uploadBannerImage, useStoreBooks } from "@/lib/api/store-client";
import { IMAGE_SIDES, shrinkImage } from "@/lib/shrink-image";
import { useAdminShop } from "@/lib/api/admin-shop";
import { BANNER_LAYOUT_LABELS, BANNER_LAYOUTS, BANNER_LIMITS, type BannerInput, type BannerLayout, type ShopBanner, type StoreBook } from "@/shared/contract";
import { SlideView } from "./store-carousel";
import { Card, Label, Loading, Segmented, SwitchRow } from "./store-kit";
import { BookCover } from "./store-ui";

export const EMPTY_BANNER: BannerInput = { title: "", text: "", layout: "books", bookIds: [], active: true };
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

  // Banner yaratilib, rasmi yuklanmay qolsa: qayta urinishda ikkinchi banner paydo bo'lmasin.
  const savedId = useRef<number | null>(null);
  const edit = (banner: ShopBanner | "new" | null) => { savedId.current = banner && banner !== "new" ? banner.id : null; setEditing(banner); };
  async function save(input: BannerInput, file: File | null) {
    const saved = await saveBanner(savedId.current, input);
    savedId.current = saved.id;
    changed(file ? await uploadBannerImage(saved.id, await shrinkImage(file, IMAGE_SIDES.banner)) : saved.items);
    edit(null);
  }
  const changed = (list: ShopBanner[]) => { setItems(list); notifyStoreChanged(); };
  async function remove(banner: ShopBanner) {
    if (!window.confirm(`«${banner.title}» banneri o‘chirilsinmi?`)) return;
    try {
      changed(await deleteBanner(banner.id));
      edit(null);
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
            <BannerForm key={banner.id} label="Bannerni tahrirlash" initial={banner} image={banner.imageUrl} color={banner.color} shopName={banner.shopName} books={books} showActive onCancel={() => edit(null)} onSave={save} />
          ) : (
            <div key={banner.id} className="mk-admin-row">
              <BannerPreview input={banner} image={banner.imageUrl} color={banner.color} shopName={banner.shopName} books={books.filter((b) => banner.bookIds.includes(b.id))} />
              <div>
                <strong>{banner.title}</strong>
                <span className="sd-muted">{BANNER_LAYOUT_LABELS[banner.layout]} · {banner.hidden ? "Market admini yashirgan" : banner.active ? "Ko‘rinadi" : "Yashirilgan"}</span>
                <div className="sm-mine-actions">
                  <button type="button" className="sd-btn is-ghost is-small" onClick={() => edit(banner)}><Pencil size={14} aria-hidden="true" />Tahrirlash</button>
                  <button type="button" className="sd-btn is-ghost is-danger is-small" onClick={() => void remove(banner)}><Trash2 size={14} aria-hidden="true" />O‘chirish</button>
                </div>
              </div>
            </div>
          ))}
          {editing === "new"
            ? <BannerForm label="Yangi banner" initial={EMPTY_BANNER} image={null} color={books[0]?.color} shopName={books[0]?.shopName} books={books} showActive onCancel={() => edit(null)} onSave={save} />
            : items.length < BANNER_LIMITS.perShop && <button type="button" className="sd-btn is-ghost" onClick={() => edit("new")}><Plus size={16} aria-hidden="true" />Banner qo‘shish</button>}
        </div>
      )}
    </>
  );
}

/** Bannerning jonli ko'rinishi; `books` — chiqadigan kitoblar, tartibi `input.bookIds` bo'yicha. */
export function BannerPreview({ input, image, color = "#143737", shopName, books }: { input: BannerInput; image: string | null; color?: string; shopName?: string | null; books: StoreBook[] }) {
  const picked = input.bookIds.flatMap((id) => books.find((b) => b.id === id) ?? []);
  const slide = {
    key: "preview", title: input.title || "Sarlavha", text: input.text, layout: input.layout, image, color, shopName: shopName ?? undefined,
    books: picked.length ? picked : books,
    action: { label: "Do‘konga o‘tish", run: nothing },
  };
  return <div className="mk-preview" aria-hidden="true" inert><SlideView slide={slide} onOpen={nothing} preview /></div>;
}

/** Shundan ko'p kitob bo'lsa tanlash ro'yxatida qidiruv chiqadi; bir vaqtda ko'rsatiladiganlari cheklangan. */
const SEARCH_FROM = 8;
const PICK_SHOWN = 40;
const fold = (text: string) => text.toLocaleLowerCase().replace(/[‘’ʻʼ`´]/g, "'");

/**
 * Banner formasi (do'kon sozlamalari va market admini). `autoBooks` — kitob tanlanmasa o'zi chiqadigan kitoblar,
 * `children` — qo'shimcha maydonlar. Saqlash xatosi formani yopmaydi.
 */
export function BannerForm({ label, initial, image, color, shopName, books, autoBooks, showActive = false, children, onCancel, onSave }: {
  label: string;
  initial: BannerInput;
  image: string | null;
  color?: string;
  shopName?: string | null;
  books: StoreBook[];
  autoBooks?: StoreBook[];
  showActive?: boolean;
  children?: ReactNode;
  onCancel: () => void;
  onSave: (input: BannerInput, file: File | null) => Promise<void>;
}) {
  const [form, setForm] = useState<BannerInput>(() => ({ title: initial.title, text: initial.text, layout: initial.layout, bookIds: initial.bookIds, active: initial.active }));
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);
  const max = form.layout === "spotlight" ? 1 : BANNER_LIMITS.books;
  const set = (patch: Partial<BannerInput>) => setForm((f) => ({ ...f, ...patch }));
  const toggle = (id: string) => set({
    bookIds: form.bookIds.includes(id) ? form.bookIds.filter((x) => x !== id) : max === 1 ? [id] : [...form.bookIds, id].slice(0, max),
  });
  // Tanlangan kitoblar doim ko'rinadi, qolganlari qidiruv bo'yicha.
  const options = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    const chosen = books.filter((b) => form.bookIds.includes(b.id));
    const rest = books.filter((b) => !form.bookIds.includes(b.id) && words.every((w) => fold(`${b.title} ${b.author} ${b.shopName}`).includes(w)));
    return [...chosen, ...rest.slice(0, PICK_SHOWN)];
  }, [books, form.bookIds, query]);
  const shown = form.bookIds.length ? books.filter((b) => form.bookIds.includes(b.id)) : autoBooks ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onSave({ ...form, bookIds: form.layout === "image" ? [] : form.bookIds.slice(0, max) }, picked?.file ?? null);
      toast.success("Banner saqlandi");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Saqlanmadi.");
      setBusy(false);
    }
  }

  return (
    <Card className="sd-pad" label={label}>
      <form className="mk-form" onSubmit={(e) => void submit(e)}>
        <BannerPreview input={form} image={picked?.url ?? image} color={color} shopName={shopName} books={shown} />
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setPicked({ file: f, url: URL.createObjectURL(f) }); e.target.value = ""; }} />
        <button type="button" className="sd-btn is-ghost" onClick={() => file.current?.click()}><ImagePlus size={17} aria-hidden="true" />{picked || image ? "Rasmni almashtirish" : "Fon rasmini tanlash"}</button>
        <p className="sd-muted">Yotiq rasm yaxshi chiqadi, masalan 1920×640. Matn chap tomonda turadi.</p>
        <div className="sd-field"><label htmlFor="bn-title">Sarlavha</label><input id="bn-title" required minLength={2} maxLength={BANNER_LIMITS.title} value={form.title} onChange={(e) => set({ title: e.target.value })} /></div>
        <div className="sd-field"><label htmlFor="bn-text">Qisqa matn</label><textarea id="bn-text" rows={2} maxLength={BANNER_LIMITS.text} value={form.text} onChange={(e) => set({ text: e.target.value })} /></div>
        {children}
        <Segmented<BannerLayout> label="Ko‘rinishi" value={form.layout} options={LAYOUT_OPTIONS} onChange={(layout) => set({ layout })} />
        {form.layout !== "image" && (books.length ? (
          <>
            {books.length > SEARCH_FROM && <div className="sd-field"><label htmlFor="bn-find">Kitobni izlash</label><input id="bn-find" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nomi, muallifi yoki do‘koni" /></div>}
            {autoBooks && !form.bookIds.length && <p className="sd-muted">Kitob tanlanmasa, mos kitoblar o‘zi chiqadi va yangilanib turadi.</p>}
            <div className="mk-pick" role="group" aria-label="Bannerdagi kitoblar">
              {options.map((b) => {
                const on = form.bookIds.slice(0, max).includes(b.id);
                return <button key={b.id} type="button" aria-pressed={on} disabled={!on && max > 1 && form.bookIds.length >= max} onClick={() => toggle(b.id)}><BookCover book={b} size="sm" /><span>{b.title}</span></button>;
              })}
            </div>
          </>
        ) : <p className="sd-muted">Sotuvda kitob yo‘q. Avval kitob qo‘shing yoki «Faqat rasm»ni tanlang.</p>)}
        {showActive && <SwitchRow title="Marketda ko‘rsatish" checked={form.active} onChange={(active) => set({ active })} />}
        <div className="sm-mine-actions">
          <button type="button" className="sd-btn is-ghost" onClick={onCancel} disabled={busy}>Bekor qilish</button>
          <button type="submit" className="sd-btn is-primary" disabled={busy}>{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
        </div>
      </form>
    </Card>
  );
}
