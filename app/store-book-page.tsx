"use client";

import { FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Bell, BellOff, Bookmark, BookOpen, Flag, Headphones, MessageCircle, Pencil, ShoppingCart, Sparkles, Star, Store, ThumbsUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteReview, fetchReviews, notifyStoreChanged, saveReview, StoreError, voteReview } from "@/lib/api/store-client";
import { relatedBooks } from "@/lib/store-related";
import { formatPrice, inStock, priceOf, STORE_LIMITS, type BookReview, type ReviewSummary, type StoreBook } from "@/shared/contract";
import { avatarLetter, avatarTone } from "@/lib/avatar-tone";
import { askAi } from "./store-ai";
import { BookCover, ExpandableText, FormattedText, RATING_WORDS, RatingLine, StarInput, Stars } from "./store-ui";
import { Chip, IconButton, Price, StockNote, TopBar } from "./store-kit";
import { BookGrid, SectionHead } from "./store-market";
import { useBlocksVersion } from "@/lib/api/safety-client";
import ReportDialog, { type Reported } from "./report-dialog";
import EbookReader from "./ebook-reader";
import EbookSourceNote from "./ebook-source";

/** Sharh vaqti: SQLite «YYYY-MM-DD HH:MM:SS» (UTC) yoki ISO; noto'g'ri qiymat — null. */
function reviewTime(value: string): Date | null {
  const d = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function ReviewDate({ value }: { value: string }) {
  const at = reviewTime(value);
  return at ? <time dateTime={at.toISOString()}>{at.toLocaleDateString("ru-RU")}</time> : null;
}

/** Kitob sahifasi: narx (chegirma bilan), ombor, javonga saqlash, savat, savol, AI xulosa, sharhlar va o'xshashlari. */
export default function StoreBookPage({ book, related, saved, notify, inCart, onBack, onOpen, onAdd, onCart, onToggleSave, onNeedLogin, onAsk, onEdit, onShop, onMarket }: {
  book: StoreBook;
  related: StoreBook[];
  saved: boolean;
  /** Tugagan kitob kelganda xabar berilsinmi (javondagi belgi). */
  notify: boolean;
  /** Savatdagi soni. */
  inCart: number;
  onBack: () => void;
  onOpen: (book: StoreBook) => void;
  onAdd: (book: StoreBook) => void;
  onCart: () => void;
  onToggleSave: (saved: boolean, notify?: boolean) => void;
  onNeedLogin: () => void;
  onAsk: () => void;
  /** Faqat kitob tahrirlash huquqi bor xodimga. */
  onEdit?: () => void;
  /** Sotuvchi do'kon vitrinasini ochish. */
  onShop?: () => void;
  onMarket: () => void;
}) {
  const [summaryText, setSummaryText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const available = inStock(book);
  /** Do‘kon kitobida faqat boshlang‘ich qism («parcha») ochiladi; bepul e-kitobda to‘liq matn («kitob»). */
  const readLabel = book.ebook?.access === "free" ? "Kitob" : "Parcha";
  const { similar, others } = useMemo(() => relatedBooks(book, related), [book, related]);
  // Mos kitob topilmasa yon ustun bo'sh qolmaydi: mashhur kitoblar ko'rsatiladi.
  const side = similar.length ? similar : others.slice(0, 5);
  const more = (similar.length ? others : others.slice(5)).slice(0, 10);
  const saleEnds = book.salePrice > 0 && book.saleUntil ? new Date(book.saleUntil).toLocaleDateString("ru-RU") : "";

  async function summarize() {
    setAiBusy(true);
    const reply = await askAi({ mode: "summary", bookId: book.id });
    setAiBusy(false);
    if (reply.needsLogin) return onNeedLogin();
    setSummaryText(reply.text);
  }

  return (
    <article className="sd-book">
      <TopBar
        onBack={onBack}
        title={book.title}
        right={onEdit && <IconButton icon={Pencil} label="Tahrirlash" onClick={onEdit} />}
      />
      <div className={`sd-book-layout${side.length ? " has-side" : ""}`}>
      <div className="sd-book-main">
      <section className="zb-book-hero sd-book-hero" style={{ ["--book" as string]: book.color }}>
        <BookCover book={book} size="lg" />
        <div className="zb-book-info">
          {book.category && <span className="zb-chip">{book.category}</span>}
          <h2>{book.title}</h2>
          <p className="zb-author">{book.author}</p>
          <div className="zb-book-facts">
            <RatingLine rating={book.rating} count={book.reviews} />
            {book.pages > 0 && <span><BookOpen size={14} />{book.pages} bet</span>}
            {book.hasAudio && <span className="zb-audio-chip"><Headphones size={14} />Audiokitob Javonda</span>}
          </div>
          <div className="sd-book-price">
            <Price book={book} size="lg" />
            {saleEnds && <small>Chegirma {saleEnds} gacha</small>}
            <StockNote stock={book.stock} />
          </div>
          <div className="zb-book-actions">
            {book.ebook && (
              <button type="button" className="zb-btn zb-read-btn" onClick={() => setReading(true)} aria-label={readLabel === "Kitob" ? "Kitobni o‘qish" : "Parcha o‘qish"} title={readLabel === "Kitob" ? "Kitobni o‘qish" : "Parcha o‘qish"}>
                <BookOpen size={18} />{readLabel}
              </button>
            )}
            {available ? (
              <button type="button" className="zb-btn zb-btn-icon zb-cart-btn" onClick={() => (inCart ? onCart() : onAdd(book))} aria-label={inCart ? `Savatda: ${inCart} ta` : "Savatga qo‘shish"} title={inCart ? `Savatda: ${inCart} ta` : "Savatga qo‘shish"}>
                <ShoppingCart size={20} />
                {inCart > 0 && <b className="zb-cart-count">{inCart}</b>}
              </button>
            ) : (
              <button type="button" className={`zb-btn zb-btn-icon${saved && notify ? " is-on" : ""}`} aria-pressed={saved && notify} aria-label="Kelganda xabar berish" title="Kelganda xabar berish" onClick={() => onToggleSave(true, !(saved && notify))}>
                {saved && notify ? <Bell size={20} /> : <BellOff size={20} />}
              </button>
            )}
            <button type="button" className={`zb-btn zb-btn-icon ${saved ? "is-on" : ""}`} aria-pressed={saved} aria-label={saved ? "Javonimdan olish" : "Javonimga saqlash"} title={saved ? "Javonimdan olish" : "Javonimga saqlash"} onClick={() => onToggleSave(!saved)}>
              <Bookmark size={20} fill={saved ? "currentColor" : "none"} />
            </button>
            <button type="button" className="zb-btn zb-btn-icon" onClick={onAsk} aria-label="Operatorga savol" title="Operatorga savol"><MessageCircle size={20} /></button>
          </div>
          {book.shopName && (
            <button type="button" className="sd-seller" onClick={onShop} disabled={!onShop}>
              <Store size={16} aria-hidden="true" /><small>Sotuvchi</small><strong>{book.shopName}</strong><ArrowUpRight size={15} aria-hidden="true" />
            </button>
          )}
          {book.ebook?.source && <EbookSourceNote source={book.ebook.source} className="zb-source" />}
        </div>
      </section>

      {book.tags.length > 0 && <div className="sd-tags">{book.tags.map((t) => <Chip key={t} tone="lojuvard">#{t}</Chip>)}</div>}

      {book.summary && (
        <section className="zb-panel">
          <h3>Kitob haqida</h3>
          <ExpandableText key={book.id} className="zb-about" text={book.summary} />
        </section>
      )}

      <section className="zb-panel zb-ai-panel">
        <div className="zb-panel-head">
          <h3><Sparkles size={18} />AI xulosa</h3>
          {!summaryText && <button type="button" className="zb-btn zb-btn-ghost" disabled={aiBusy} onClick={() => void summarize()}>{aiBusy ? "Tayyorlanmoqda..." : "Xulosa olish"}</button>}
        </div>
        {summaryText ? <FormattedText className="zb-ai-text" text={summaryText} /> : <p className="zb-muted">Asosiy g‘oya, muhim xulosalar va kimga foydali ekanini AI qisqacha tushuntiradi.</p>}
      </section>

      <Reviews bookId={book.id} onNeedLogin={onNeedLogin} />

      </div>
      {side.length > 0 && (
        <aside className="sd-book-side" aria-label={similar.length ? "O‘xshash kitoblar" : "Mashhur kitoblar"}>
          <h3>{similar.length ? "O‘xshash kitoblar" : "Mashhur kitoblar"}</h3>
          <div className="sd-side-list">
            {side.map((b) => (
              <button key={b.id} type="button" className={`sd-side-book${inStock(b) ? "" : " is-out"}`} onClick={() => onOpen(b)}>
                <BookCover book={b} size="sm" />
                <span>
                  <strong>{b.title}</strong><small>{b.author}</small>
                  {inStock(b) ? <b className={b.salePrice > 0 ? "is-sale" : ""}>{formatPrice(priceOf(b))}</b> : <em>Tugagan</em>}
                </span>
              </button>
            ))}
          </div>
        </aside>
      )}
      </div>
      {more.length > 0 && (
        <section className="sd-section">
          <SectionHead title="Boshqa kitoblar" action="Marketga o‘tish" onAction={onMarket} />
          <BookGrid books={more} onOpen={onOpen} onAdd={onAdd} />
        </section>
      )}
      {reading && <EbookReader book={book} onClose={() => setReading(false)} onBuy={() => { setReading(false); if (available) onAdd(book); }} />}
    </article>
  );
}

/** Boshqalarning sharhlaridan dastlab shunchasi ko'rinadi; qolgani «Yana N ta sharh» bilan ochiladi. */
const REVIEWS_PREVIEW = 3;

/** Sharhlar tartibi (UX audit: «Eng yangi / Eng foydali / Avval past baholar»). */
const REVIEW_SORTS = [
  { id: "new", label: "Eng yangi" },
  { id: "helpful", label: "Eng foydali" },
  { id: "low", label: "Avval past baholar" },
] as const;
type ReviewSort = (typeof REVIEW_SORTS)[number]["id"];

function sortReviews(items: BookReview[], sort: ReviewSort): BookReview[] {
  const time = (r: BookReview) => reviewTime(r.updatedAt)?.getTime() ?? 0;
  return [...items].sort((a, b) =>
    sort === "helpful" ? b.helpful - a.helpful || time(b) - time(a)
      : sort === "low" ? a.rating - b.rating || time(b) - time(a)
        : time(b) - time(a));
}

/** 5★ → 1★ taqsimoti: har yulduz uchun ulush chizig'i. */
function RatingBars({ distribution, count }: { distribution: number[]; count: number }) {
  return (
    <ul className="sd-rv-bars" aria-label="Baholar taqsimoti">
      {[5, 4, 3, 2, 1].map((star) => {
        const n = distribution[star - 1] ?? 0;
        const share = count ? Math.round((n / count) * 100) : 0;
        return (
          <li key={star}>
            <span>{star}<Star size={11} fill="currentColor" aria-hidden="true" /></span>
            <span className="sd-rv-bar" aria-hidden="true"><i style={{ width: `${share}%` }} /></span>
            <span className="sd-rv-bar-n">{n}<span className="sr-only"> ta {star} yulduzli baho</span></span>
          </li>
        );
      })}
    </ul>
  );
}

type FocusTarget = "field" | "edit" | "delete" | "keep" | "rate";

/**
 * Sharhlar («ixcham karta»): o'rtacha baho bitta yulduz bilan; o'z sharhi alohida kartada (qalam — tahrirlash,
 * savat — o'chirish, tasdiq bilan); baho bosilganda yozish maydoni ochiladi; boshqalarning sharhi baho belgisi bilan.
 */
function Reviews({ bookId, onNeedLogin }: { bookId: string; onNeedLogin: () => void }) {
  const headingId = useId();
  const section = useRef<HTMLElement>(null);
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [sort, setSort] = useState<ReviewSort>("new");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  // Bosilgan tugma yo'qolganda (karta ↔ forma) fokus mantiqiy joyga o'tadi — klaviatura foydalanuvchisi adashmaydi.
  const pendingFocus = useRef<FocusTarget | null>(null);
  const blocks = useBlocksVersion();

  const apply = useCallback((next: ReviewSummary) => {
    setSummary(next);
    const own = next.items.find((r) => r.mine);
    setRating(own?.rating ?? 0);
    setBody(own?.body ?? "");
    setEditing(false);
    setConfirming(false);
    setError("");
  }, []);

  useEffect(() => {
    let alive = true;
    fetchReviews(bookId)
      .then((next) => { if (alive) apply(next); })
      .catch((e: Error) => { if (alive) { setError(e.message); setSummary({ average: 0, count: 0, items: [], distribution: [0, 0, 0, 0, 0] }); } });
    return () => { alive = false; };
  }, [bookId, apply, blocks]);

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const element = target === "rate"
      ? section.current?.querySelector<HTMLElement>('.zb-star-input [tabindex="0"]')
      : ({ field, edit: editButton, delete: deleteButton, keep: keepButton })[target].current;
    element?.focus();
  }, [editing, confirming]);

  async function run(action: () => Promise<ReviewSummary>, success: string): Promise<boolean> {
    setBusy(true);
    try {
      apply(await action());
      notifyStoreChanged();
      toast.success(success);
      return true;
    } catch (e) {
      if (e instanceof StoreError && e.status === 401) onNeedLogin();
      else toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const mine = summary?.items.find((r) => r.mine);
  const others = sortReviews(summary?.items.filter((r) => !r.mine) ?? [], sort);
  // «Foydali» ovozi formani qayta ochmaydi: faqat sharhlar ro'yxati yangilanadi.
  const vote = async (review: BookReview) => {
    try {
      const next = await voteReview(review.id, !review.voted);
      setSummary(next);
    } catch (e) {
      if (e instanceof StoreError && e.status === 401) onNeedLogin();
      else toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
    }
  };
  const [reported, setReported] = useState<Reported | null>(null);
  const visible = showAll ? others : others.slice(0, REVIEWS_PREVIEW);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rating || busy) return;
    pendingFocus.current = "edit";
    const saved = await run(() => saveReview(bookId, { rating, body: body.trim() }), mine ? "Sharhingiz yangilandi" : "Sharhingiz saqlandi");
    if (!saved) pendingFocus.current = null;
  };
  const pickRating = (value: number) => {
    setRating(value);
    setEditing(true);
  };
  const startEdit = () => {
    pendingFocus.current = "field";
    setEditing(true);
  };
  const cancelEdit = () => {
    if (mine) pendingFocus.current = "edit";
    setRating(mine?.rating ?? 0);
    setBody(mine?.body ?? "");
    setEditing(false);
  };
  const removeMine = async () => {
    pendingFocus.current = "rate";
    if (!(await run(() => deleteReview(bookId), "Sharh o‘chirildi"))) pendingFocus.current = null;
  };
  const askDelete = (open: boolean) => {
    pendingFocus.current = open ? "keep" : "delete";
    setConfirming(open);
  };

  return (
    <section ref={section} className="zb-panel sd-rv" aria-labelledby={headingId}>
      <ReportDialog item={reported} onClose={() => setReported(null)} />
      <div className="sd-rv-head">
        <h3 id={headingId}>Sharhlar</h3>
        {summary?.count ? (
          <span className="sd-rv-score" title="O‘rtacha baho">
            <Star size={15} fill="currentColor" aria-hidden="true" />
            {summary.average.toFixed(1)}<span className="sr-only"> / 5,</span>
            <span>· {summary.count} baho</span>
          </span>
        ) : null}
      </div>
      {summary && summary.count > 0 && <RatingBars distribution={summary.distribution} count={summary.count} />}

      {mine && !editing ? (
        <div className="sd-rv-box">
          <div className="sd-rv-mine-top">
            <span className="sd-rv-label">Sizning sharhingiz</span>
            {!confirming && (
              <span className="sd-rv-actions">
                <button ref={editButton} type="button" className="sd-rv-icon" aria-label="Sharhni tahrirlash" title="Tahrirlash" onClick={startEdit}>
                  <Pencil size={17} aria-hidden="true" />
                </button>
                <button ref={deleteButton} type="button" className="sd-rv-icon is-danger" aria-label="Sharhni o‘chirish" title="O‘chirish" onClick={() => askDelete(true)}>
                  <Trash2 size={17} aria-hidden="true" />
                </button>
              </span>
            )}
          </div>
          <div className="sd-rv-meta"><Stars value={mine.rating} size={13} /><ReviewDate value={mine.updatedAt} /></div>
          {mine.body && <p className="sd-rv-text">{mine.body}</p>}
          {confirming && (
            <div className="sd-rv-confirm" role="group" aria-label="O‘chirishni tasdiqlash">
              <span>Sharh o‘chirilsinmi?</span>
              <button ref={keepButton} type="button" className="sd-rv-btn is-text" disabled={busy} onClick={() => askDelete(false)}>Bekor qilish</button>
              <button type="button" className="sd-rv-btn is-danger" disabled={busy} onClick={() => void removeMine()}>
                {busy ? "O‘chirilmoqda..." : "O‘chirish"}
              </button>
            </div>
          )}
        </div>
      ) : (
        <form className={`sd-rv-box sd-rv-form${editing ? " is-open" : ""}`} onSubmit={(e) => void submit(e)}>
          <div className="sd-rv-form-top">
            <span className="sd-rv-label">{editing ? "Sizning bahoyingiz" : "Kitobni baholang"}</span>
            {editing && rating > 0 && <span className="sd-rv-word">{RATING_WORDS[rating]}</span>}
          </div>
          <StarInput value={rating} onChange={pickRating} size={editing ? 30 : 34} />
          {editing ? (
            <>
              <textarea
                ref={field}
                aria-label="Sharh matni"
                maxLength={STORE_LIMITS.reviewBody}
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Kitob sizga nima berdi? Boshqalarga tavsiya qilasizmi?"
              />
              <div className="sd-rv-foot">
                <span className="sd-rv-count">{body.length}/{STORE_LIMITS.reviewBody}</span>
                <button type="button" className="sd-rv-btn is-text" disabled={busy} onClick={cancelEdit}>Bekor qilish</button>
                <button type="submit" className="sd-rv-btn is-primary" disabled={busy || !rating}>
                  {busy ? "Saqlanmoqda..." : mine ? "Saqlash" : "Yuborish"}
                </button>
              </div>
            </>
          ) : (
            <small className="sd-rv-hint">Yulduzni bosing — keyin fikr yozishingiz mumkin</small>
          )}
        </form>
      )}

      {error && <p className="sd-error" role="alert">{error}</p>}
      {summary === null ? (
        <p className="sd-rv-note" role="status">Yuklanmoqda...</p>
      ) : others.length === 0 ? (
        !mine && <p className="sd-rv-note">Hali sharh yo‘q. Birinchi bo‘lib fikr bildiring.</p>
      ) : (
        <>
          {others.length > 1 && (
            <div className="sd-rv-sort" role="group" aria-label="Sharhlar tartibi">
              {REVIEW_SORTS.map((item) => (
                <button key={item.id} type="button" className={sort === item.id ? "is-active" : ""} aria-pressed={sort === item.id} onClick={() => setSort(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
          )}
          <ul className="sd-rv-list">
            {visible.map((r) => <ReviewItem key={r.id} review={r} onVote={() => void vote(r)} onReport={() => setReported({ target: "review", id: String(r.id), name: r.name })} />)}
          </ul>
          {others.length > REVIEWS_PREVIEW && (
            <button type="button" className="sd-rv-more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? "Kamroq ko‘rsatish" : `Yana ${others.length - REVIEWS_PREVIEW} ta sharh`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function ReviewItem({ review, onVote, onReport }: { review: BookReview; onVote: () => void; onReport: () => void }) {
  return (
    <li>
      <span className="sd-rv-avatar" style={{ background: avatarTone(review.name) }} aria-hidden="true">{avatarLetter(review.name)}</span>
      <div>
        <div className="sd-rv-item-head">
          <strong>{review.name}</strong>
          <span className="sd-rv-chip"><Star size={11} fill="currentColor" aria-hidden="true" />{review.rating}<span className="sr-only"> / 5</span></span>
          <ReviewDate value={review.updatedAt} />
        </div>
        {review.body && <p className="sd-rv-text">{review.body}</p>}
        <button type="button" className={`sd-rv-vote${review.voted ? " is-on" : ""}`} aria-pressed={review.voted} onClick={onVote}>
          <ThumbsUp size={13} aria-hidden="true" /> Foydali{review.helpful > 0 && <span> · {review.helpful}</span>}
        </button>
        <button type="button" className="sd-rv-vote" onClick={onReport} aria-label={`${review.name} sharhi ustidan shikoyat`}><Flag size={13} aria-hidden="true" /> Shikoyat</button>
      </div>
    </li>
  );
}
