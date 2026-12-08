"use client";

/**
 * Post yoki maqola yozish (va tahrirlash) oynasi.
 *
 * Tepada — albom (30 tagacha rasm), so'ng maqola sarlavhasi, kitob tegi
 * va formatlangan matn. Fayllar tanlanishi bilan fonda yuklanadi.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { GripVertical, ImagePlus, Loader2, Megaphone, Newspaper, Palette, RotateCcw, Send, StickyNote, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CARD_LIMITS, COMMUNITY_LIMITS, type CardDesign, type MediaItem, type PostFormat } from "@/shared/contract/community";
import { BookPicker, type BookOption } from "./book-picker";
import { CardEditor, EMPTY_CARD } from "./card-editor";
import type { ReadingPost } from "../social-types";
import { RichEditor, type RichEditorHandle } from "./editor";
import { mediaSrc } from "./rich-text";
import { LoginRequiredError, MEDIA_ACCEPT, apiCall, uploadMedia } from "./upload";

/** Sarlavha maydoni matnga qarab o'sadi (tahrirlashda uzun sarlavha ham to'liq ko'rinsin). */
function fitHeight(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

type Slot = { key: string; kind: "image" | "video"; preview: string; item?: MediaItem; progress: number; error?: string; file?: File };

/** Yangi post qaysi holatda ochilsin: «Yaratish» menyusi va «Haftaning kitobi» kartasidan. */
export type ComposerPreset = {
  format: PostFormat;
  /** Faqat moderator uchun ma'noli: e'lon sifatida ochiladi. */
  announce?: boolean;
  /** Kitob tegi oldindan qo'yiladi. */
  book?: string;
  /** Ochilishi bilan rasm tanlash oynasi chiqadi (brauzer ruxsat bersa). */
  pickImages?: boolean;
};

const NO_BOOKS: BookOption[] = [];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tahrirlanayotgan post (to'liq — `content` bilan). */
  editing?: ReadingPost | null;
  moderator: boolean;
  /** Yangi post uchun boshlang'ich holat (tahrirlashda e'tiborga olinmaydi). */
  preset?: ComposerPreset | null;
  /** Kitob tegi uchun takliflar: haftaning kitobi, javondagilar va katalog. */
  books?: BookOption[];
  onPublished: (id: string, edited: boolean) => void;
  onLoginRequired: () => void;
};

export function Composer({ open, onOpenChange, editing, moderator, preset, books, onPublished, onLoginRequired }: Props) {
  // Yopilganda tana o'chadi — keyingi ochilishda muharrir toza boshlanadi.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <ComposerBody key={editing?.id ?? "new"} editing={editing} moderator={moderator} preset={editing ? null : preset} books={books} onClose={() => onOpenChange(false)} onPublished={onPublished} onLoginRequired={onLoginRequired} />}
    </Dialog>
  );
}

function ComposerBody({ editing, moderator, preset, books = NO_BOOKS, onClose, onPublished, onLoginRequired }: Omit<Props, "open" | "onOpenChange"> & { onClose: () => void }) {
  const editor = useRef<RichEditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [format, setFormat] = useState<PostFormat>(editing?.format ?? preset?.format ?? "post");
  const [announce, setAnnounce] = useState(editing ? editing.kind === "announcement" : Boolean(moderator && preset?.announce));
  const [title, setTitle] = useState(editing?.title ?? "");
  const [book, setBook] = useState(editing?.book ?? preset?.book ?? "");
  const [design, setDesign] = useState<CardDesign>(editing?.design ?? EMPTY_CARD);
  const card = format === "card";
  const [length, setLength] = useState(editing?.body.length ?? 0);
  const [inlinePending, setInlinePending] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [slots, setSlots] = useState<Slot[]>(() =>
    (editing?.attachments ?? []).flatMap((id) => {
      const item = editing?.media.find((m) => m.id === id);
      return item ? [{ key: item.id, kind: item.kind, preview: mediaSrc(item), item, progress: 1 }] : [];
    }),
  );

  const limit = format === "article" ? COMMUNITY_LIMITS.articleText : card ? CARD_LIMITS.text : COMMUNITY_LIMITS.postText;
  const used = card ? design.text.length : length;
  const uploading = slots.some((slot) => !slot.item && !slot.error) || inlinePending > 0;
  const needsTitle = !card && (format === "article" || announce);

  const patch = (key: string, value: Partial<Slot>) => setSlots((list) => list.map((slot) => (slot.key === key ? { ...slot, ...value } : slot)));

  const start = useCallback((slot: Slot) => {
    if (!slot.file) return;
    uploadMedia(slot.file, (progress) => patch(slot.key, { progress }))
      .then((item) => patch(slot.key, { item, progress: 1, error: undefined }))
      .catch((error: unknown) => {
        if (error instanceof LoginRequiredError) {
          setSlots((list) => list.filter((s) => s.key !== slot.key));
          onLoginRequired();
          return;
        }
        patch(slot.key, { error: error instanceof Error ? error.message : "Yuklanmadi." });
      });
  }, [onLoginRequired]);

  // Oyna yopilganda vaqtinchalik ko'rinish havolalarini bo'shatamiz.
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  // Mobil klaviatura ochilganda layout viewport kichrayMAYDI, shuning uchun oyna balandligini
  // visualViewport bo'yicha olamiz. Faqat to'liq ekran (<=700px) rejimida, desktop CSS ga tegmaymiz.
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    const mobile = window.matchMedia("(max-width: 700px)");
    if (!vv) return;
    const update = () => setViewportHeight(mobile.matches ? vv.height : null);
    update();
    vv.addEventListener("resize", update);
    mobile.addEventListener("change", update);
    return () => {
      vv.removeEventListener("resize", update);
      mobile.removeEventListener("change", update);
    };
  }, []);

  const addFiles = (files: File[]) => {
    const media = files.filter((f) => f.type.startsWith("image/"));
    const room = COMMUNITY_LIMITS.attachments - slots.length;
    if (media.length > room) toast(`Tepaga ${COMMUNITY_LIMITS.attachments} tagacha rasm qo'yiladi.`);
    const added = media.slice(0, Math.max(0, room)).map<Slot>((file) => ({
      key: crypto.randomUUID(),
      kind: file.type.startsWith("video/") ? "video" : "image",
      preview: URL.createObjectURL(file),
      progress: 0,
      file,
    }));
    if (!added.length) return;
    added.forEach((slot) => previews.current.add(slot.preview));
    setSlots((list) => [...list, ...added]);
    setDirty(true);
    added.forEach(start);
  };

  const remove = (key: string) => {
    setSlots((list) => list.filter((slot) => slot.key !== key));
    setDirty(true);
  };

  const move = (key: string, step: number) => setSlots((list) => {
    const i = list.findIndex((slot) => slot.key === key);
    const j = i + step;
    if (i < 0 || j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  /** Sudrab tartiblash (kompyuterda); telefonda ‹ › tugmalari. */
  const [dragKey, setDragKey] = useState<string | null>(null);
  const reorder = (from: string, to: string) => setSlots((list) => {
    const i = list.findIndex((slot) => slot.key === from);
    const j = list.findIndex((slot) => slot.key === to);
    if (i < 0 || j < 0 || i === j) return list;
    const next = [...list];
    const [moved] = next.splice(i, 1);
    next.splice(j, 0, moved);
    return next;
  });

  const close = () => {
    if ((dirty || length > 0 || design.text || design.stickers.length) && !busy && !window.confirm("Yozganlaringiz saqlanmaydi. Yopilsinmi?")) return;
    onClose();
  };

  const publish = async () => {
    if (busy) return;
    if (uploading) { toast("Fayllar yuklanib bo'lishini kuting."); return; }
    if (needsTitle && !title.trim()) { toast.error(announce ? "E'lon sarlavhasini yozing." : "Maqola sarlavhasini yozing."); return; }
    const content = card ? [] : editor.current?.getDoc() ?? [];
    const attachments = card ? [] : slots.flatMap((slot) => (slot.item ? [slot.item.id] : []));
    const cardDesign = card ? { ...design, text: design.text.trim() } : null;
    if (cardDesign && !cardDesign.text && !cardDesign.stickers.length) { toast.error("Kartaga matn yozing yoki stiker qo'shing."); return; }
    if (!cardDesign && !content.length && !attachments.length) { toast.error("Matn yozing yoki rasm qo'shing."); return; }
    setBusy(true);
    try {
      const input = { format, kind: announce ? "announcement" : "post", title: needsTitle ? title.trim() : "", book: book.trim(), content, attachments, design: cardDesign };
      const result = editing
        ? await apiCall<{ id: string }>(`/community/posts/${editing.id}`, { method: "PUT", body: JSON.stringify(input) })
        : await apiCall<{ id: string }>("/community/posts", { method: "POST", body: JSON.stringify(input) });
      onPublished(result.id, Boolean(editing));
      onClose();
    } catch (error) {
      if (error instanceof LoginRequiredError) onLoginRequired();
      else toast.error(error instanceof Error ? error.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  };

  const heading = editing ? "Tahrirlash" : announce ? "E'lon yozish" : format === "article" ? "Maqola yozish" : card ? "Karta yasash" : "Post yozish";

  return (
    <DialogContent
      className="post-composer"
      style={viewportHeight ? { height: viewportHeight } : undefined}
      showCloseButton={false}
      // «Rasm bilan post»: oyna DOMga tushgach tanlov oynasi ochiladi (portal effektlardan keyin o'rnatiladi).
      // Brauzer bloklasa, albomdagi «Rasm qo'shing» tugmasi baribir ko'rinib turadi.
      onOpenAutoFocus={() => { if (preset?.pickImages) fileInput.current?.click(); }}
      onEscapeKeyDown={(e) => {
        e.preventDefault();
        // Kitoblar ro'yxati ochiq bo'lsa, Esc faqat uni yopadi (BookPicker o'zi yopadi).
        if (e.target instanceof Element && e.target.closest('[role="combobox"][aria-expanded="true"]')) return;
        close();
      }}
      onPointerDownOutside={(e) => e.preventDefault()}
      onInteractOutside={(e) => e.preventDefault()}
    >
      <header className="composer-head">
        <button type="button" className="icon-btn" onClick={close} aria-label="Yopish" title="Yopish"><X size={22} /></button>
        <DialogTitle>{heading}</DialogTitle>
        <button type="button" className="button composer-publish" onClick={() => void publish()} disabled={busy || (!card && uploading) || used > limit}>
          {busy ? <Loader2 size={17} className="spin" /> : <Send size={17} />}
          {editing ? "Saqlash" : "Joylash"}
        </button>
      </header>
      <DialogDescription className="sr-only">Matn va rasm bilan post yoki maqola yozing.</DialogDescription>

      <div className="composer-scroll">
        <div className="composer-modes" role="radiogroup" aria-label="Turi">
          <button type="button" role="radio" aria-checked={format === "post"} onClick={() => setFormat("post")}><StickyNote size={16} />Post</button>
          <button type="button" role="radio" aria-checked={format === "article"} onClick={() => setFormat("article")}><Newspaper size={16} />Maqola</button>
          <button type="button" role="radio" aria-checked={card} onClick={() => setFormat("card")}><Palette size={16} />Karta</button>
          {moderator && (
            <label className="announce-toggle"><input type="checkbox" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} /><Megaphone size={16} />E&apos;lon</label>
          )}
        </div>

        {card && <CardEditor design={design} onChange={(next) => { setDesign(next); setDirty(true); }} book={book} onBookChange={(next) => { setBook(next); setDirty(true); }} />}

        {!card && slots.length > 1 && (
          <p className="composer-order-hint"><GripVertical size={15} aria-hidden="true" /><span>Raqam — ko‘rsatish tartibi (karusel). Sudrang yoki ‹ › bilan suring.</span></p>
        )}
        {!card && <section className={`composer-album count-${Math.min(slots.length, 10)}`} aria-label="Rasmlar">
          {slots.map((slot, i) => (
            <div
              className={`composer-slot${slot.error ? " has-error" : ""}${dragKey === slot.key ? " is-dragging" : ""}`}
              key={slot.key}
              draggable={slots.length > 1}
              onDragStart={(e) => { setDragKey(slot.key); e.dataTransfer.effectAllowed = "move"; }}
              onDragOver={(e) => { if (dragKey) e.preventDefault(); }}
              onDrop={(e) => { e.preventDefault(); if (dragKey) reorder(dragKey, slot.key); setDragKey(null); }}
              onDragEnd={() => setDragKey(null)}
            >
              {slots.length > 1 && <span className="composer-slot-num" aria-label={`${i + 1}-o‘rin`}>{i + 1}</span>}
              {slot.kind === "video"
                ? <video src={slot.item ? `${mediaSrc(slot.item)}#t=0.1` : slot.preview} muted playsInline preload="metadata" />
                : <img src={slot.item ? mediaSrc(slot.item) : slot.preview} alt="" />}
              {!slot.item && !slot.error && <span className="composer-progress"><i style={{ width: `${Math.round(slot.progress * 100)}%` }} /></span>}
              {slot.error && (
                <button type="button" className="composer-retry" onClick={() => { patch(slot.key, { error: undefined, progress: 0 }); start(slot); }} title={slot.error}>
                  <RotateCcw size={16} />Qayta
                </button>
              )}
              <div className="composer-slot-tools">
                <button type="button" onClick={() => remove(slot.key)} aria-label="Olib tashlash"><X size={15} /></button>
              </div>
              {slots.length > 1 && (
                <div className="composer-slot-move">
                  <button type="button" onClick={() => move(slot.key, -1)} disabled={i === 0} aria-label={`${i + 1}-rasmni oldinga surish`}>‹</button>
                  <button type="button" onClick={() => move(slot.key, 1)} disabled={i === slots.length - 1} aria-label={`${i + 1}-rasmni orqaga surish`}>›</button>
                </div>
              )}
            </div>
          ))}
          {slots.length >= COMMUNITY_LIMITS.attachments && <p className="composer-full" role="status">Albom to‘ldi ({COMMUNITY_LIMITS.attachments}/{COMMUNITY_LIMITS.attachments}). Yangi rasm qo‘shish uchun avval bittasini olib tashlang.</p>}
          {slots.length < COMMUNITY_LIMITS.attachments && (
            <button type="button" className={`composer-add${slots.length ? "" : " is-empty"}`} onClick={() => fileInput.current?.click()}>
              <ImagePlus size={slots.length ? 22 : 28} />
              {!slots.length && <span><strong>Rasm qo&apos;shing</strong><small>Tepada chiqadi · {COMMUNITY_LIMITS.attachments} tagacha</small></span>}
            </button>
          )}
          <input ref={fileInput} type="file" accept={MEDIA_ACCEPT} multiple hidden onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        </section>}

        {needsTitle && (
          <textarea
            className="composer-title"
            rows={1}
            placeholder={announce ? "E'lon sarlavhasi" : "Maqola sarlavhasi"}
            maxLength={COMMUNITY_LIMITS.title}
            value={title}
            aria-label="Sarlavha"
            ref={fitHeight}
            onChange={(e) => { setTitle(e.target.value.replace(/\n/g, " ")); setDirty(true); fitHeight(e.target); }}
          />
        )}
        {!announce && <BookPicker value={book} books={books} onChange={(next) => { setBook(next); setDirty(true); }} />}

        {!card && <RichEditor
          ref={editor}
          initial={editing?.content ?? null}
          media={editing?.media}
          article={format === "article"}
          placeholder={format === "article" ? "Maqolangizni yozing… Matnni belgilab formatlang, rasmni matn orasiga qo'ying." : "Fikringiz, taassurot yoki iqtibos…"}
          onChange={setLength}
          onPendingChange={setInlinePending}
          onLoginRequired={onLoginRequired}
        />}
      </div>

      <footer className="composer-foot">
        <span className={used > limit ? "is-over" : ""}>{used.toLocaleString("ru-RU")} / {limit.toLocaleString("ru-RU")}</span>
        <span className="composer-hint">{card ? "Matn va kitob nomini kartaning o‘zida yozing, stikerni sudrang" : "Matnni belgilang — qalin, kursiv, spoiler, havola…"}</span>
      </footer>
    </DialogContent>
  );
}
