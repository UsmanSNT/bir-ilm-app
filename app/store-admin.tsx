"use client";

/**
 * Do'kon boshqaruvi (xodimlar): Panel, Buyurtmalar, Chat qutisi, Kitoblar.
 * Kim nimani ko'radi — do'kon roli bo'yicha (egasi / menejer / operator), Bir Ilm rolidan mustaqil.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Bot, BookOpen, CheckCircle2, Eye, EyeOff, Info, MessageCircle, Package, Pencil, Phone, Plus, Receipt, RotateCcw, Search, Settings, TrendingUp, UserCheck, UserMinus, Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { notifyCatalogChanged, updateBook, useStoreCatalog } from "@/lib/api/books-client";
import {
  fetchAdminInbox,
  fetchAdminOrders,
  fetchDashboard,
  fetchQuickReplies,
  notifyStoreChanged,
  patchConversation,
} from "@/lib/api/store-client";
import { useStoreRefresh } from "@/lib/api/store-live";
import {
  ADMIN_INBOX_FILTERS,
  ADMIN_INBOX_LABELS,
  DELIVERY_LABELS,
  formatPrice,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  STORE_LIMITS,
  type AdminConversation,
  type AdminInbox,
  type AdminInboxFilter,
  type Book,
  type DashboardPeriod,
  type OrderStatus,
  type QuickReply,
  type StoreDashboard,
  type StoreMe,
  type StoreOrder,
} from "@/shared/contract";
import BookEditor from "./book-editor";
import StoreChatThread, { type ThreadMeta } from "./store-chat";
import { BookCover } from "./store-ui";
import { Chip, dateLabel, Empty, IconButton, initialOf, Label, Loading, Price, Segmented, shortTime, TopBar } from "./store-kit";

export type AdminTab = "panel" | "orders" | "chat" | "books";
/** Bo'lim ochilganda qo'llanadigan filtr (masalan, paneldagi «Chek tekshiruvi» → chat «To‘lov tekshiruvi»). */
export type AdminPreset = { chat?: AdminInboxFilter; orders?: OrderStatus | "all"; books?: BookFilter };
export type AdminThreadRef = { userId: string; orderId: string | null; title: string };

// ── Panel ───────────────────────────────────────────────────────────

const PERIODS: [DashboardPeriod, string][] = [["today", "Bugun"], ["week", "Hafta"], ["month", "Oy"]];

export function AdminDashboard({ onTab, onSettings, onStats }: { onTab: (tab: AdminTab, preset?: AdminPreset) => void; onSettings: () => void; onStats: () => void }) {
  const [period, setPeriod] = useState<DashboardPeriod>("today");
  const [data, setData] = useState<StoreDashboard | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    fetchDashboard(period).then((d) => { setData(d); setError(""); }).catch((e: Error) => setError(e.message));
  }, [period]);
  useEffect(load, [load]);
  useStoreRefresh(load);

  const tiles = data ? [
    { key: "orders", label: "Yangi buyurtma", value: String(data.newOrders), icon: Package, tone: "lojuvard", onClick: () => onTab("orders", { orders: "new" }) },
    { key: "revenue", label: "Tushum", value: formatPrice(data.revenue), icon: Wallet, tone: "firuza", onClick: () => onTab("orders", { orders: "all" }) },
    { key: "receipts", label: "Chek tekshiruvi", value: String(data.receiptsPending), icon: Receipt, tone: "tilla", alert: data.receiptsPending > 0, onClick: () => onTab("chat", { chat: "payment" }) },
    { key: "unanswered", label: "Javobsiz", value: String(data.unanswered), icon: MessageCircle, tone: "anor", alert: data.waitingHour > 0, sub: data.waitingHour ? `${data.waitingHour} tasi 1 soatdan beri` : undefined, onClick: () => onTab("chat", { chat: "new" }) },
    { key: "stock", label: "Kam qolgan", value: String(data.lowStock), icon: AlertTriangle, tone: "kulrang", onClick: () => onTab("books", { books: "low" }) },
  ] as const : [];

  return (
    <>
      <TopBar large title="Panel" sub="Do‘kon boshqaruvi" right={<><IconButton icon={TrendingUp} label="Statistika" onClick={onStats} /><IconButton icon={Settings} label="Do‘kon sozlamalari" onClick={onSettings} /></>} />
      <Segmented label="Davr" value={period} onChange={(p) => { setData(null); setPeriod(p); }} options={PERIODS} />
      {error && <p className="sd-error" role="alert">{error}</p>}
      {!data ? <Loading /> : (
        <>
          <div className="sd-kpis">
            {tiles.map((t) => (
              <button key={t.key} type="button" className={`sd-kpi is-${t.tone}${"alert" in t && t.alert ? " is-alert" : ""}`} onClick={t.onClick}>
                <span className="sd-kpi-icon"><t.icon size={18} /></span>
                <strong>{t.value}</strong>
                <small>{t.label}</small>
                {"sub" in t && t.sub && <em>{t.sub}</em>}
              </button>
            ))}
          </div>
          <Label action={<button type="button" className="sd-link" onClick={onStats}>To‘liq statistika</button>}>Ko‘p sotilgan</Label>
          {!data.topBooks.length ? <p className="sd-note">Bu davrda sotuv yo‘q.</p> : (
            <ol className="sd-top-books">
              {data.topBooks.map((b, i) => (
                <li key={b.bookId}>
                  <span className="sd-rank">{i + 1}</span>
                  <BookCover book={{ title: b.title, author: "", color: b.color, coverUrl: b.coverUrl }} size="sm" />
                  <span className="sd-row-text"><strong>{b.title}</strong><small>{b.qty} ta sotildi</small></span>
                  <strong>{formatPrice(b.revenue)}</strong>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </>
  );
}

// ── Buyurtmalar ─────────────────────────────────────────────────────

export function AdminOrders({ initial = "new", onOpen }: { initial?: OrderStatus | "all"; onOpen: (thread: AdminThreadRef) => void }) {
  const [filter, setFilter] = useState<OrderStatus | "all">(initial);
  const [orders, setOrders] = useState<StoreOrder[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    fetchAdminOrders(filter === "all" ? undefined : filter)
      .then((items) => { setOrders(items); setError(""); })
      .catch((e: Error) => { setOrders((prev) => prev ?? []); setError(e.message); });
  }, [filter]);
  useEffect(load, [load]);
  useStoreRefresh(load);

  return (
    <>
      <TopBar large title="Buyurtmalar" />
      <div className="sd-chips" role="group" aria-label="Holat bo‘yicha">
        {(["all", ...ORDER_STATUSES] as const).map((s) => (
          <button key={s} type="button" aria-pressed={filter === s} onClick={() => { setOrders(null); setFilter(s); }}>{s === "all" ? "Barchasi" : ORDER_STATUS_LABELS[s]}</button>
        ))}
      </div>
      {error && <p className="sd-error" role="alert">{error}</p>}
      {orders === null ? <Loading /> : !orders.length ? <Empty icon={Package} title="Buyurtma yo‘q" text="Bu holatda buyurtma topilmadi." /> : (
        <ul className="sd-list">
          {orders.map((o) => (
            <li key={o.id}>
              <article className="sd-order is-admin">
                <button type="button" className="sd-order-main" onClick={() => onOpen({ userId: o.userId, orderId: o.id, title: o.name })}>
                  <span className="sd-order-head"><strong>{o.name}</strong><span className="sd-status" data-status={o.status}>{ORDER_STATUS_LABELS[o.status]}</span></span>
                  <span className="sd-muted">№ {o.id} · {dateLabel(o.createdAt)} · {DELIVERY_LABELS[o.delivery]}</span>
                  <span className="sd-muted sd-clamp">{o.lines.map((l) => `${l.title} ×${l.qty}`).join(", ")}</span>
                  <span className="sd-order-foot">
                    <strong>{formatPrice(o.total)}</strong>
                    {o.receiptPending && <Chip tone="tilla">Chek keldi</Chip>}
                    {o.adminUnread > 0 && <b className="sd-count" aria-label={`${o.adminUnread} ta o‘qilmagan`}>{o.adminUnread}</b>}
                  </span>
                </button>
                <a className="sd-icon is-boxed" href={`tel:${o.phone}`} aria-label={`${o.name}ga qo‘ng‘iroq`} title={o.phone}><Phone size={17} /></a>
              </article>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ── Chat qutisi ─────────────────────────────────────────────────────

export function AdminInboxScreen({ initial = "open", onOpen }: { initial?: AdminInboxFilter; onOpen: (thread: AdminThreadRef) => void }) {
  const [filter, setFilter] = useState<AdminInboxFilter>(initial);
  const [inbox, setInbox] = useState<AdminInbox | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    fetchAdminInbox(filter).then((d) => { setInbox(d); setError(""); }).catch((e: Error) => setError(e.message));
  }, [filter]);
  useEffect(load, [load]);
  useStoreRefresh(load);

  return (
    <>
      <TopBar large title="Chat" sub="Xaridorlar yozishmalari" />
      <div className="sd-chips" role="group" aria-label="Filtr">
        {ADMIN_INBOX_FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {ADMIN_INBOX_LABELS[f]}{inbox && inbox.counts[f] > 0 && <small>{inbox.counts[f]}</small>}
          </button>
        ))}
      </div>
      {error && <p className="sd-error" role="alert">{error}</p>}
      {!inbox ? <Loading /> : !inbox.items.length ? <Empty icon={MessageCircle} title="Yozishma yo‘q" text="Bu filtrda hozircha hech narsa yo‘q." /> : <ConversationSections items={inbox.items} onOpen={onOpen} />}
    </>
  );
}

/** Yozishmalar bo'limlarga ajratilgan ro'yxati (bo'sh bo'limlar ko'rsatilmaydi). */
export function ConversationSections({ items, onOpen }: { items: AdminConversation[]; onOpen: (thread: AdminThreadRef) => void }) {
  const sections = CONVERSATION_SECTIONS.map((section) => ({ ...section, items: items.filter(section.match) })).filter((section) => section.items.length);
  return sections.map((section) => (
    <section key={section.id} className={`sd-conv-section is-${section.id}`} aria-label={section.title}>
      <header>
        <h2>{section.title} <small>{section.items.length}</small></h2>
        <p>{section.hint}</p>
      </header>
      <ul className="sd-conv-list">
        {section.items.map((c) => <li key={c.key}><ConversationRow c={c} onOpen={() => onOpen({ userId: c.userId, orderId: c.orderId, title: c.name })} /></li>)}
      </ul>
    </section>
  ));
}

/** Qutidagi bo'limlar: avval javob kutayotganlar, keyin javob berilganlar, hal qilinganlar va xodimning o'z yozishmasi. */
const CONVERSATION_SECTIONS: { id: "waiting" | "answered" | "resolved" | "self"; title: string; hint: string; match: (c: AdminConversation) => boolean }[] = [
  { id: "waiting", title: "Javob kutmoqda", hint: "Xaridor yozgan, do‘kon hali javob bermagan.", match: (c) => !c.self && c.waiting },
  { id: "answered", title: "Javob berilgan", hint: "So‘nggi xabar do‘kondan: xaridor javobi kutilmoqda.", match: (c) => !c.self && !c.waiting && !c.resolved },
  { id: "resolved", title: "Hal qilingan", hint: "Yopilgan yozishmalar. Xaridor yozsa, qayta ochiladi.", match: (c) => !c.self && !c.waiting && c.resolved },
  { id: "self", title: "Siz xaridor sifatida", hint: "Bu sizning o‘z savolingiz: bu yerdan yozilgan javob o‘zingizga boradi.", match: (c) => c.self },
];

const LAST_BY_LABEL: Record<NonNullable<AdminConversation["lastBy"]>, string> = { buyer: "Xaridor", staff: "Do‘kon", auto: "Avtojavob" };

/** Bitta yozishma qatori: kim, nima haqida, so'nggi xabar kimdan, nechta yangi. */
function ConversationRow({ c, onOpen }: { c: AdminConversation; onOpen: () => void }) {
  const state = c.self ? "self" : c.waiting ? "waiting" : c.resolved ? "resolved" : "answered";
  return (
    <button type="button" className={`sd-conv is-${state}${c.unread ? " has-unread" : ""}`} onClick={onOpen}>
      <span className="sd-conv-avatar" aria-hidden>{initialOf(c.name)}</span>
      <span className="sd-conv-body">
        <span className="sd-conv-top">
          <strong>{c.self ? `${c.name} (siz)` : c.name}</strong>
          <time dateTime={c.lastAt}>{shortTime(c.lastAt)}</time>
        </span>
        <span className="sd-conv-topic">
          {c.orderId
            ? <><Package size={13} aria-hidden /><span className="sd-conv-topic-text">{c.orderTotal !== null && `${formatPrice(c.orderTotal)} · `}№ {c.orderId}</span>{c.orderStatus && <i>{ORDER_STATUS_LABELS[c.orderStatus]}</i>}</>
            : c.bookTitle ? <><BookOpen size={13} aria-hidden />{c.bookTitle}</> : <><MessageCircle size={13} aria-hidden />Umumiy savol</>}
        </span>
        <span className="sd-conv-preview">
          {c.lastBy && <b className={`is-${c.lastBy}`}>{LAST_BY_LABEL[c.lastBy]}:</b>} {c.preview || "—"}
        </span>
        {(c.receiptPending || c.fromAi || c.assigneeName) && (
          <span className="sd-conv-tags">
            {c.receiptPending && <Chip tone="tilla"><Receipt size={12} />Chek tekshiruvi</Chip>}
            {c.fromAi && <Chip tone="lojuvard"><Bot size={12} />AI dan</Chip>}
            {c.assigneeName && <Chip tone="kulrang"><UserCheck size={12} />{c.assigneeName}</Chip>}
          </span>
        )}
      </span>
      {c.unread > 0 && <b className="sd-conv-new" aria-label={`${c.unread} ta yangi xabar`}>{c.unread > 99 ? "99+" : c.unread}</b>}
    </button>
  );
}

/** Bitta yozishma (xodim): biriktirish, hal qilish, tezkor javoblar, rekvizit va chek tekshiruvi. */
export function AdminThread({ thread, myId, onBack }: { thread: AdminThreadRef; myId: string; onBack: () => void }) {
  const [meta, setMeta] = useState<ThreadMeta | null>(null);
  const [replies, setReplies] = useState<QuickReply[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    fetchQuickReplies().then((items) => { if (alive) setReplies(items); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  async function patch(change: { assigneeId?: string | null; resolved?: boolean }, success: string) {
    setBusy(true);
    try {
      const next = await patchConversation({ userId: thread.userId, ...(thread.orderId ? { orderId: thread.orderId } : {}), ...change });
      setMeta((m) => (m ? { ...m, ...next } : m));
      toast.success(success);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }

  const mine = meta?.assigneeId === myId;
  const self = thread.userId === myId;
  return (
    <div className="sd-thread">
      <TopBar
        onBack={onBack}
        title={meta?.name ?? thread.title}
        sub={self ? "Siz xaridor sifatida" : `Xaridor · ${thread.orderId ? `Buyurtma № ${thread.orderId}` : "umumiy savol"}`}
        right={meta && <>
          <button type="button" className={`sd-icon${mine ? " is-on" : ""}`} disabled={busy} onClick={() => void patch({ assigneeId: mine ? null : myId }, mine ? "Biriktirish olib tashlandi" : "Sizga biriktirildi")} aria-label={mine ? "Biriktirishni olib tashlash" : "O‘zimga olish"} title={mine ? "Biriktirishni olib tashlash" : "O‘zimga olish"}>
            {mine ? <UserMinus size={20} /> : <UserCheck size={20} />}
          </button>
          <button type="button" className={`sd-icon${meta.resolved ? " is-on" : ""}`} disabled={busy} onClick={() => void patch({ resolved: !meta.resolved }, meta.resolved ? "Qayta ochildi" : "Hal qilindi")} aria-label={meta.resolved ? "Qayta ochish" : "Hal qilindi deb belgilash"} title={meta.resolved ? "Qayta ochish" : "Hal qilindi"}>
            {meta.resolved ? <RotateCcw size={20} /> : <CheckCircle2 size={20} />}
          </button>
        </>}
      />
      {self && (
        <p className="sd-self-note" role="note">
          <Info size={16} aria-hidden />
          <span>Bu siz <strong>xaridor sifatida</strong> yozgan yozishma. Bu yerdan yuborgan javobingiz o‘zingizga, «Hisobim → Xabarlar»ga boradi.</span>
        </p>
      )}
      {meta && (meta.assigneeId || meta.resolved) && (
        <p className="sd-thread-meta">
          {meta.resolved && <Chip tone="firuza"><CheckCircle2 size={12} />Hal qilingan</Chip>}
          {meta.assigneeId && <Chip tone="kulrang"><UserCheck size={12} />{mine ? "Sizga biriktirilgan" : "Boshqa xodimga biriktirilgan"}</Chip>}
        </p>
      )}
      <StoreChatThread
        side="admin"
        customerId={thread.userId}
        orderId={thread.orderId}
        quickReplies={replies}
        onMeta={setMeta}
        empty={thread.orderId ? "Bu buyurtma bo‘yicha xabar yo‘q. Rekvizitlarni shu yerdan yuboring." : "Hali xabar yo‘q."}
      />
    </div>
  );
}

// ── Kitoblar ────────────────────────────────────────────────────────

export type BookFilter = "all" | "sale" | "low" | "discount" | "hidden";
const BOOK_FILTERS: [BookFilter, string][] = [["all", "Barchasi"], ["sale", "Sotuvda"], ["low", "Kam qolgan"], ["discount", "Chegirmada"], ["hidden", "Sotilmaydi"]];
const matchBook: Record<BookFilter, (b: Book) => boolean> = {
  all: () => true,
  sale: (b) => b.price > 0,
  low: (b) => b.stock !== null && b.stock <= 2,
  discount: (b) => b.salePrice > 0,
  hidden: (b) => b.price === 0,
};

export function AdminBooks({ me, initial = "all" }: { me: StoreMe; initial?: BookFilter }) {
  const catalog = useStoreCatalog();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BookFilter>(initial);
  const [editing, setEditing] = useState<{ book: Book | null } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.items.filter((b) => matchBook[filter](b) && (!q || `${b.title} ${b.author}`.toLowerCase().includes(q)));
  }, [catalog.items, query, filter]);

  if (!me.can.books) return <><TopBar large title="Kitoblar" /><Empty icon={BookOpen} title="Ruxsat yo‘q" text="Kitoblarni do‘kon egasi yoki menejeri tahrirlaydi." /></>;

  async function savePrice(book: Book, value: number) {
    if (!Number.isInteger(value) || value < 0 || value > STORE_LIMITS.maxPrice) return void toast.error("Narx butun wonda (₩), 0 dan 10 000 000 gacha bo‘lsin.");
    if (value === book.price) return;
    if (book.salePrice > 0 && value > 0 && book.salePrice >= value) return void toast.error("Narx chegirma narxidan katta bo‘lsin.");
    setSaving(book.id);
    try {
      await updateBook(book.id, { price: value });
      notifyCatalogChanged();
      notifyStoreChanged();
      catalog.reload();
      toast.success(value ? `«${book.title}»: ${formatPrice(value)}` : `«${book.title}» sotuvdan olindi`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      setSaving(null);
      setPrices((p) => { const next = { ...p }; delete next[book.id]; return next; });
    }
  }

  return (
    <>
      <TopBar large title="Kitoblar" sub={`${catalog.items.length} ta kitob`} right={<IconButton icon={Plus} label="Yangi kitob" tone="lojuvard" onClick={() => setEditing({ book: null })} />} />
      <label className="sd-search">
        <Search size={19} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Kitob yoki muallif" aria-label="Kitobni qidirish" />
      </label>
      <div className="sd-chips" role="group" aria-label="Filtr">
        {BOOK_FILTERS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}<small>{catalog.items.filter(matchBook[id]).length}</small></button>
        ))}
      </div>
      {catalog.error && <p className="sd-error" role="alert">{catalog.error}</p>}
      {catalog.loading ? <Loading /> : !shown.length ? <p className="sd-note">Kitob topilmadi.</p> : (
        <ul className="sd-list">
          {shown.map((b) => {
            const onSale = b.price > 0;
            const value = prices[b.id] ?? (b.price ? String(b.price) : "");
            return (
              <li key={b.id} className="sd-line sd-admin-book">
                <span className="sd-line-cover"><BookCover book={b} size="sm" /></span>
                <span className="sd-line-info">
                  <strong>{b.title}</strong>
                  <small>{b.author || "Muallif ko‘rsatilmagan"}{b.category ? ` · ${b.category}` : ""}</small>
                  <span className="sd-line-tags">
                    {onSale ? <Chip tone="firuza"><Eye size={12} />Sotuvda</Chip> : <Chip tone="kulrang"><EyeOff size={12} />Sotilmaydi</Chip>}
                    {b.salePrice > 0 && <Price book={b} size="sm" />}
                    {b.stock !== null && <Chip tone={b.stock === 0 ? "anor" : b.stock <= 2 ? "tilla" : "kulrang"}>Omborda: {b.stock}</Chip>}
                    {b.featured && <Chip tone="lojuvard">Tanlov</Chip>}
                  </span>
                </span>
                <span className="sd-line-side">
                  <label className="sd-price-input">
                    <input
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder="Narx"
                      aria-label={`${b.title} narxi (₩ won)`}
                      value={value}
                      disabled={saving === b.id}
                      onChange={(e) => setPrices((p) => ({ ...p, [b.id]: e.target.value.replace(/\D/g, "").slice(0, 8) }))}
                      onBlur={() => prices[b.id] !== undefined && void savePrice(b, prices[b.id] === "" ? 0 : Number(prices[b.id]))}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                    />
                    <span>₩</span>
                  </label>
                  <button type="button" className="sd-icon is-boxed" onClick={() => setEditing({ book: b })} aria-label={`${b.title} ni tahrirlash`} title="Tahrirlash"><Pencil size={16} /></button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <BookEditor kind="store" open={Boolean(editing)} book={editing?.book ?? null} onClose={() => { setEditing(null); notifyStoreChanged(); catalog.reload(); }} />
    </>
  );
}
