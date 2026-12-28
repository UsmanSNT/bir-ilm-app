"use client";

/**
 * «Hisobim» — faqat do'konga tegishli: buyurtmalar, xabarlar, savat, baholar va do'kon sozlamalari
 * (aloqa ma'lumoti, bildirishnomalar, manzillar). Bir Ilm profili va sozlamalaridan alohida.
 */
import { FormEvent, useEffect, useState } from "react";
import {
  Bell, Bookmark, BookOpen, Crown, LogIn, MapPin, MessageCircle, Package, Plus, Settings, ShoppingBag, Sparkles, Star, Store, Trash2, UserRound, X,
} from "lucide-react";
import { toast } from "sonner";
import {
  addAddress,
  deleteAddress,
  fetchAddresses,
  fetchMyReviews,
  fetchStoreProfile,
  saveStoreProfile,
  updateAddress,
} from "@/lib/api/store-client";
import {
  DEFAULT_STORE_PREFS,
  DELIVERY_LABELS,
  formatPrice,
  ORDER_STATUS_BUYER_LABELS,
  STORE_ADDRESS_LIMIT,
  STORE_LIMITS,
  STORE_ROLE_LABELS,
  type MyReview,
  type StoreAddress,
  type StoreAttention,
  type StoreBook,
  type StoreMe,
  type StoreOrder,
  type StorePrefs,
  type StoreProfile,
  type Viewer,
} from "@/shared/contract";
import { OrderProgress } from "./order-status";
import { buyerCanCancel, CancelOrderSheet } from "./store-order-card";
import { BookCover } from "./store-ui";
import { Card, Chip, dateLabel, Empty, initialOf, Label, Loading, Row, Segmented, SwitchRow, TopBar } from "./store-kit";

export type AccountView = "orders" | "inbox" | "cart" | "shelf" | "reviews" | "settings" | "ai" | "my-shops" | "admin-shops";

export function AccountHome({ viewer, me, attention, cartCount, shelfCount, orders, unread, birIlmAdmin = false, onView, onAdmin, onLogin }: {
  viewer: Viewer | null; me: StoreMe | null; attention: StoreAttention; cartCount: number; shelfCount: number;
  orders: StoreOrder[] | null; unread: number; birIlmAdmin?: boolean; onView: (view: AccountView) => void; onAdmin: () => void; onLogin: () => void;
}) {
  const signedIn = Boolean(viewer?.signedIn);
  const active = orders?.filter((o) => o.status !== "delivered" && o.status !== "cancelled").length ?? 0;
  return (
    <>
      <Card className="sd-profile">
        <span className="sd-avatar">
          {/* eslint-disable-next-line @next/next/no-img-element -- profil rasmi tashqi manzil bo'lishi mumkin */}
          {viewer?.avatarUrl ? <img src={viewer.avatarUrl} alt="" /> : initialOf(viewer?.name ?? "")}
        </span>
        <span className="sd-profile-text">
          <strong>{signedIn ? viewer?.name || "Kitobxon" : "Mehmon"}</strong>
          <small>{signedIn ? (viewer?.username ? `@${viewer.username}` : "Kitob do‘koni xaridori") : "Buyurtma va javon uchun kiring"}</small>
          {me?.role && <Chip tone="tilla">{STORE_ROLE_LABELS[me.role]}</Chip>}
        </span>
        {!signedIn && <button type="button" className="sd-btn is-primary is-small" onClick={onLogin}><LogIn size={16} />Kirish</button>}
      </Card>

      {signedIn && (
        <div className="sd-stats">
          <button type="button" onClick={() => onView("orders")}><strong>{orders?.length ?? "—"}</strong><small>Buyurtma</small></button>
          <button type="button" onClick={() => onView("cart")}><strong>{cartCount}</strong><small>Savatda</small></button>
          <button type="button" onClick={() => onView("shelf")}><strong>{shelfCount}</strong><small>Javonda</small></button>
        </div>
      )}

      {me?.role && (
        <>
          <Label>Boshqaruv</Label>
          <Card>
            <Row icon={Crown} tone="tilla" title="Do‘kon boshqaruvi" sub={`${me.shops.find((s) => s.id === me.shopId)?.name ?? "Do‘kon"} · panel, buyurtmalar, chat`} badge={attention.total} onClick={onAdmin} />
          </Card>
        </>
      )}

      <Label>Kitob bozori</Label>
      <Card>
        <Row icon={Store} tone="firuza" title="Do‘konim" sub={me?.shops.length ? `${me.shops.length} ta do‘kon · ochish va boshqarish` : "O‘z do‘koningizni oching va kitob soting"} onClick={() => onView("my-shops")} />
        {birIlmAdmin && <Row icon={Crown} tone="anor" title="Boshqaruv paneli" sub="Do‘konlar, foydalanuvchilar, tashriflar, xavfsizlik" onClick={() => onView("admin-shops")} />}
      </Card>

      <Label>Xaridlar</Label>
      <Card>
        <Row icon={Package} tone="lojuvard" title="Buyurtmalarim" value={active ? `${active} ta faol` : undefined} onClick={() => onView("orders")} />
        <Row icon={MessageCircle} tone="firuza" title="Xabarlar" sub="Operator va buyurtma yozishmalari" badge={unread} onClick={() => onView("inbox")} />
        <Row icon={ShoppingBag} tone="anor" title="Savat" value={cartCount ? `${cartCount} ta` : undefined} onClick={() => onView("cart")} />
        <Row icon={Bookmark} tone="firuza" title="Javonim" sub="Saqlangan kitoblar" value={shelfCount ? `${shelfCount} ta` : undefined} onClick={() => onView("shelf")} />
        <Row icon={Star} tone="tilla" title="Baholarim" onClick={() => onView("reviews")} />
      </Card>

      <Label>Sozlamalar</Label>
      <Card>
        <Row icon={Settings} title="Do‘kon sozlamalari" sub="Aloqa, manzillar, bildirishnomalar" onClick={() => onView("settings")} />
        <Row icon={Sparkles} tone="lojuvard" title="AI maslahatchi" onClick={() => onView("ai")} />
      </Card>
      <p className="sd-foot">Do‘kon hisobi Bir Ilm sozlamalaridan alohida: bu yerdagi o‘zgarishlar faqat do‘konga tegishli.</p>
    </>
  );
}

function SignIn({ text, onLogin }: { text: string; onLogin: () => void }) {
  return <Empty icon={UserRound} title="Kirish kerak" text={text} action={<button type="button" className="sd-btn is-primary" onClick={onLogin}>Kirish</button>} />;
}

type OrderFilter = "active" | "all";
const isActive = (o: StoreOrder) => o.status !== "delivered" && o.status !== "cancelled";

export function OrdersScreen({ orders, signedIn, onBack, onOpen, onLogin, onCatalog }: {
  orders: StoreOrder[] | null; signedIn: boolean; onBack: () => void; onOpen: (order: StoreOrder) => void; onLogin: () => void; onCatalog: () => void;
}) {
  const [filter, setFilter] = useState<OrderFilter>("active");
  const shown = (orders ?? []).filter((o) => filter === "all" || isActive(o));
  return (
    <>
      <TopBar onBack={onBack} title="Buyurtmalarim" />
      {!signedIn ? <SignIn text="Buyurtmalaringiz kirgan hisobingizda saqlanadi." onLogin={onLogin} /> : orders === null ? <Loading /> : !orders.length ? (
        <Empty icon={Package} title="Hali buyurtma yo‘q" text="Buyurtma bergach, holati shu yerda ko‘rinadi." action={<button type="button" className="sd-btn is-primary" onClick={onCatalog}>Katalogga o‘tish</button>} />
      ) : (
        <>
          <Segmented label="Buyurtmalar" value={filter} onChange={setFilter} options={[["active", "Faol"], ["all", "Hammasi"]]} />
          {!shown.length ? <p className="sd-note">Faol buyurtma yo‘q.</p> : (
            <ul className="sd-list">
              {shown.map((o) => (
                <li key={o.id}>
                  <button type="button" className="sd-order" onClick={() => onOpen(o)}>
                    <span className="sd-order-head"><strong>№ {o.id}</strong><span className="sd-status" data-status={o.status}>{ORDER_STATUS_BUYER_LABELS[o.status]}</span></span>
                    <span className="sd-muted">{dateLabel(o.createdAt)} · {o.lines.reduce((n, l) => n + l.qty, 0)} ta kitob · {DELIVERY_LABELS[o.delivery]}</span>
                    <span className="sd-order-foot">
                      <strong>{formatPrice(o.total)}</strong>
                      {o.receiptPending && <Chip tone="tilla">Chek tekshirilmoqda</Chip>}
                      {o.userUnread > 0 && <b className="sd-count">{o.userUnread}</b>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

/** Buyurtma sahifasi: jarayon, kitoblar, yetkazish, jami; chat va (to'lovgacha) bekor qilish. */
export function OrderScreen({ order, books, onBack, onChat, onOpenBook, onChanged }: {
  order: StoreOrder; books: StoreBook[]; onBack: () => void; onChat: () => void; onOpenBook: (book: StoreBook) => void; onChanged: (order: StoreOrder) => void;
}) {
  const [cancelling, setCancelling] = useState(false);
  const byId = new Map(books.map((b) => [b.id, b]));
  const itemsTotal = order.lines.reduce((n, l) => n + l.price * l.qty, 0);

  return (
    <>
      <TopBar onBack={onBack} title={`№ ${order.id}`} sub={dateLabel(order.createdAt)} />
      <Card className="sd-pad">
        <div className="sd-order-head"><strong>{ORDER_STATUS_BUYER_LABELS[order.status]}</strong>{order.receiptPending && <Chip tone="tilla">Chek tekshirilmoqda</Chip>}</div>
        <OrderProgress status={order.status} />
        {buyerCanCancel(order) && <p className="sd-hint">To‘lov rekvizitlari chatda. To‘lagach, chek rasmini chatga yuboring. To‘lovdan oldin buyurtmani bekor qilishingiz mumkin.</p>}
      </Card>

      <Label>Kitoblar</Label>
      <Card>
        {order.lines.map((l) => {
          const book = byId.get(l.bookId);
          return (
            <div key={l.bookId} className="sd-order-line">
              {book ? <button type="button" className="sd-line-cover" onClick={() => onOpenBook(book)} aria-label={`${l.title} haqida`}><BookCover book={book} size="sm" /></button> : <span className="sd-line-cover is-missing"><BookOpen size={18} /></span>}
              <span className="sd-line-info"><strong>{l.title}</strong><small>{l.qty} × {formatPrice(l.price)}</small></span>
              <strong>{formatPrice(l.qty * l.price)}</strong>
            </div>
          );
        })}
      </Card>

      <Label>Yetkazish</Label>
      <Card className="sd-pad">
        <p className="sd-addr"><MapPin size={17} />{order.delivery === "pickup" ? DELIVERY_LABELS.pickup : order.address}</p>
        <p className="sd-muted">{order.name} · {order.phone}{order.telegram ? ` · @${order.telegram}` : ""}</p>
        {order.note && <p className="sd-muted">Izoh: {order.note}</p>}
      </Card>

      <Card className="sd-totals">
        <dl>
          <div><dt>Kitoblar</dt><dd>{formatPrice(itemsTotal)}</dd></div>
          <div><dt>Yetkazish</dt><dd>{order.deliveryFee ? formatPrice(order.deliveryFee) : "Bepul"}</dd></div>
          <div className="is-sum"><dt>Jami</dt><dd>{formatPrice(order.total)}</dd></div>
        </dl>
      </Card>

      <div className="sd-actions">
        {buyerCanCancel(order) && <button type="button" className="sd-btn is-ghost is-danger" onClick={() => setCancelling(true)}><X size={16} />Bekor qilish</button>}
        <button type="button" className="sd-btn is-primary" onClick={onChat}>
          <MessageCircle size={17} />Buyurtma chati{order.userUnread > 0 && <b className="sd-count">{order.userUnread}</b>}
        </button>
      </div>
      {cancelling && <CancelOrderSheet order={order} onClose={() => setCancelling(false)} onCancelled={onChanged} />}
    </>
  );
}

export function ReviewsScreen({ books, signedIn, onBack, onOpen, onLogin }: { books: StoreBook[]; signedIn: boolean; onBack: () => void; onOpen: (book: StoreBook) => void; onLogin: () => void }) {
  const [reviews, setReviews] = useState<MyReview[] | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    fetchMyReviews().then((r) => { if (alive) setReviews(r); }).catch(() => { if (alive) setReviews([]); });
    return () => { alive = false; };
  }, [signedIn]);
  return (
    <>
      <TopBar onBack={onBack} title="Baholarim" />
      {!signedIn ? <SignIn text="Baholaringiz kirgan hisobingizda saqlanadi." onLogin={onLogin} /> : reviews === null ? <Loading /> : !reviews.length ? (
        <Empty icon={Star} title="Baholar yo‘q" text="Kitob sahifasida baho va sharh qoldirsangiz, shu yerda chiqadi." />
      ) : (
        <ul className="sd-list">
          {reviews.map((r) => {
            const book = books.find((b) => b.id === r.bookId);
            return (
              <li key={r.bookId}>
                <button type="button" className="sd-line is-button" onClick={() => book && onOpen(book)} disabled={!book}>
                  {book ? <span className="sd-line-cover"><BookCover book={book} size="sm" /></span> : <span className="sd-line-cover is-missing"><BookOpen size={18} /></span>}
                  <span className="sd-line-info">
                    <strong>{r.title}</strong>
                    <span className="sd-stars" aria-label={`${r.rating} yulduz`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                    {r.body && <em>{r.body}</em>}
                    <small>{dateLabel(r.updatedAt)}</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

const PREF_ROWS: [keyof StorePrefs, string, string][] = [
  ["notifyOrders", "Buyurtma holati", "Tasdiqlandi, yo‘lga chiqdi, yetkazildi"],
  ["notifyReplies", "Operator javoblari", "Chatdagi yangi xabarlar"],
  ["notifyRestock", "Kitob qaytib keldi", "Javonimdagi tugagan kitob kelganda"],
  ["notifyPromos", "Chegirmalar", "Do‘kon aksiyalari va yangi kitoblar"],
];

/** Do'kon sozlamalari: aloqa ma'lumoti, bildirishnomalar va manzillar. */
export function SettingsScreen({ signedIn, onBack, onLogin }: { signedIn: boolean; onBack: () => void; onLogin: () => void }) {
  const [profile, setProfile] = useState<StoreProfile | null>(null);
  const [addresses, setAddresses] = useState<StoreAddress[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<{ label: string; address: string } | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    fetchStoreProfile().then((p) => { if (alive) setProfile(p); }).catch(() => { if (alive) setProfile({ name: "", phone: "", telegram: "", address: "", prefs: DEFAULT_STORE_PREFS }); });
    fetchAddresses().then((a) => { if (alive) setAddresses(a); }).catch(() => { if (alive) setAddresses([]); });
    return () => { alive = false; };
  }, [signedIn]);

  if (!signedIn) return <><TopBar onBack={onBack} title="Do‘kon sozlamalari" /><SignIn text="Do‘kon sozlamalari kirgan hisobingizda saqlanadi." onLogin={onLogin} /></>;
  if (!profile) return <><TopBar onBack={onBack} title="Do‘kon sozlamalari" /><Loading /></>;

  const set = (key: "name" | "phone" | "telegram") => (e: { target: { value: string } }) => setProfile((p) => (p ? { ...p, [key]: e.target.value } : p));

  async function save(next: StoreProfile, quiet = false) {
    setBusy(true);
    setError("");
    try {
      setProfile(await saveStoreProfile({ name: next.name, phone: next.phone, telegram: next.telegram, prefs: next.prefs }));
      if (!quiet) toast.success("Saqlandi");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlanmadi.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => { e.preventDefault(); void save(profile); };
  const togglePref = (key: keyof StorePrefs, value: boolean) => {
    const next = { ...profile, prefs: { ...profile.prefs, [key]: value } };
    setProfile(next);
    void save(next, true);
  };

  async function addressAction(action: () => Promise<StoreAddress[]>, success?: string) {
    setBusy(true);
    try {
      setAddresses(await action());
      if (success) toast.success(success);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addNew(e: FormEvent) {
    e.preventDefault();
    if (!adding) return;
    const ok = await addressAction(() => addAddress({ label: adding.label.trim(), address: adding.address.trim(), isDefault: !addresses?.length }), "Manzil qo‘shildi");
    if (ok) setAdding(null);
  }

  return (
    <>
      <TopBar onBack={onBack} title="Do‘kon sozlamalari" />
      <form onSubmit={submit} aria-label="Aloqa ma’lumoti">
        <Label>Aloqa</Label>
        <Card className="sd-pad">
          <div className="sd-field"><label htmlFor="sp-name">Ism</label><input id="sp-name" value={profile.name} maxLength={STORE_LIMITS.name} onChange={set("name")} autoComplete="name" disabled={busy} /></div>
          <div className="sd-field"><label htmlFor="sp-phone">Telefon</label><input id="sp-phone" inputMode="tel" placeholder="+998 90 123 45 67" value={profile.phone} onChange={set("phone")} autoComplete="tel" disabled={busy} /></div>
          <div className="sd-field"><label htmlFor="sp-tg">Telegram</label><input id="sp-tg" placeholder="@nom" value={profile.telegram} onChange={set("telegram")} autoComplete="off" disabled={busy} /></div>
          {error && <p className="sd-error" role="alert">{error}</p>}
          <button type="submit" className="sd-btn is-primary is-block" disabled={busy}>{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
        </Card>
      </form>

      <Label action={addresses && addresses.length < STORE_ADDRESS_LIMIT && !adding ? <button type="button" className="sd-link" onClick={() => setAdding({ label: "", address: "" })}><Plus size={14} />Qo‘shish</button> : undefined}>Manzillar</Label>
      <Card>
        {addresses === null ? <Loading /> : !addresses.length && !adding ? <p className="sd-note">Hali manzil yo‘q. Buyurtma berishda yozgan manzilingiz shu yerga saqlanadi.</p> : addresses.map((a) => (
          <div key={a.id} className="sd-address">
            <MapPin size={17} />
            <span className="sd-row-text"><strong>{a.label || "Manzil"}{a.isDefault && <Chip tone="firuza">Asosiy</Chip>}</strong><small>{a.address}</small></span>
            {!a.isDefault && <button type="button" className="sd-link" disabled={busy} onClick={() => void addressAction(() => updateAddress(a.id, { isDefault: true }), "Asosiy manzil o‘zgardi")}>Asosiy qilish</button>}
            <button type="button" className="sd-icon" disabled={busy} aria-label="Manzilni o‘chirish" onClick={() => window.confirm("Manzil o‘chirilsinmi?") && void addressAction(() => deleteAddress(a.id))}><Trash2 size={17} /></button>
          </div>
        ))}
        {adding && (
          <form className="sd-pad sd-address-form" onSubmit={(e) => void addNew(e)}>
            <div className="sd-field"><label htmlFor="ad-label">Nomi (ixtiyoriy)</label><input id="ad-label" placeholder="Uy, ish…" maxLength={30} value={adding.label} onChange={(e) => setAdding({ ...adding, label: e.target.value })} /></div>
            <div className="sd-field"><label htmlFor="ad-address">Manzil</label><textarea id="ad-address" rows={3} maxLength={STORE_LIMITS.address} placeholder="Shahar, ko‘cha, uy, pochta indeksi" value={adding.address} onChange={(e) => setAdding({ ...adding, address: e.target.value })} /></div>
            <div className="sd-actions">
              <button type="button" className="sd-btn is-ghost" onClick={() => setAdding(null)}>Bekor</button>
              <button type="submit" className="sd-btn is-primary" disabled={busy || adding.address.trim().length < 8}>Saqlash</button>
            </div>
          </form>
        )}
      </Card>

      <Label>Bildirishnomalar</Label>
      <Card>
        {PREF_ROWS.map(([key, title, sub]) => <SwitchRow key={key} title={title} sub={sub} checked={profile.prefs[key]} disabled={busy} onChange={(v) => togglePref(key, v)} />)}
      </Card>
      <p className="sd-foot"><Bell size={13} /> Do‘kon xabarlari faqat do‘kon ichida ko‘rinadi — Bir Ilm bildirishnomalariga aralashmaydi.</p>
      <p className="sd-foot"><Bookmark size={13} /> Javonim va savat ham faqat do‘konga tegishli.</p>
    </>
  );
}
