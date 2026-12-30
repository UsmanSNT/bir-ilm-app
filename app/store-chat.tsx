"use client";

/**
 * Do'kon yozishmasi (xaridor ham, xodim ham shu oynadan foydalanadi).
 * Xabar turlari: matn, rasm, buyurtma kartasi, to'lov rekvizitlari (nusxalash bilan), chek (holati bilan), tizim xabari.
 * Buyurtma yozishmasida tepada holat paneli (keyingi qadam bilan); xaridor to'lovdan oldin buyurtmani bekor qila oladi.
 * O‘z xabari yonidagi «⋯» orqali matnni tahrirlash va xabarni o‘chirish mumkin (`MessageSheet`).
 * Yangi xabarlar jonli keladi (WS belgisi → HTTP orqali qayta o'qish); o'qildi belgisi va tezkor javoblar bor.
 */
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Bot, Check, CheckCheck, Clock, Copy, CreditCard, ImagePlus, MoreHorizontal, Pencil, Receipt, Send, ShoppingBag, Trash2, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { toast } from "sonner";
import {
  deleteChatMessage,
  editChatMessage,
  fetchAdminThread,
  fetchChat,
  reviewReceipt,
  sendAdminImage,
  sendAdminReply,
  sendChatImage,
  sendChatMessage,
  sendRequisites,
  StoreError,
} from "@/lib/api/store-client";
import { useProtectedImage } from "@/lib/api/protected-image";
import { useStoreRefresh } from "@/lib/api/store-live";
import {
  formatPrice,
  STORE_CHAT_IMAGE_TYPES,
  STORE_LIMITS,
  type QuickReply,
  type StoreMessage,
  type StoreOrder,
} from "@/shared/contract";
import { buyerCanCancel, CancelOrderSheet, copyText, messageAnchor, OrderCard, OrderPanel } from "./store-order-card";

const hm = (iso: string) => new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
function dayOf(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Bugun";
  if (d.toDateString() === yesterday.toDateString()) return "Kecha";
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const RECEIPT_LABEL = { pending: "Chek · tekshirilmoqda", approved: "Chek · tasdiqlandi", rejected: "Chek · rad etildi" } as const;

/** Himoyalangan chat rasmi. Ilovada u token bilan alohida yuklanadi — shu paytda o'rni bo'sh ko'rinadi. */
function ChatImage({ src, alt }: { src: string; alt: string }) {
  const image = useProtectedImage(src);
  if (image.failed) return <span className="sc-image-note" role="status">Rasm yuklanmadi</span>;
  if (!image.src) return <span className="sc-image-note" role="status">Rasm yuklanmoqda…</span>;
  // eslint-disable-next-line @next/next/no-img-element -- chat rasmi himoyalangan media yo'lidan
  return <img src={image.src} alt={alt} loading="lazy" />;
}

function Bubble({ m, mine, read, side, order, onZoom, onReview, onMenu }: {
  m: StoreMessage; mine: boolean; read: boolean; side: "user" | "admin";
  /** Buyurtma xabari uchun — shu buyurtmaning joriy ma'lumoti (tuzilmali karta chiziladi). */
  order: StoreOrder | null;
  onZoom: (url: string) => void; onReview: (m: StoreMessage, decision: "approve" | "reject") => void; onMenu: (m: StoreMessage) => void;
}) {
  const anchor = messageAnchor(m.id);
  if (m.kind === "status" || m.kind === "system") return <li id={anchor} className="sc-system"><span>{m.body}</span></li>;

  const meta = (
    <span className="sc-meta">
      {!mine && <em className="sc-who">{side === "admin" ? "Xaridor" : "Do‘kon"}</em>}
      {m.edited && <em>tahrirlangan</em>}
      {m.auto && <em>Avtojavob</em>}
      {m.viaAi && <em><Bot size={12} />AI orqali</em>}
      <time dateTime={m.createdAt}>{hm(m.createdAt)}</time>
      {mine && (read ? <CheckCheck size={14} aria-label="O‘qildi" /> : <Check size={14} aria-label="Yuborildi" />)}
      {(m.canEdit || m.canDelete) && (
        <button type="button" className="sc-more" onClick={() => onMenu(m)} aria-label="Xabarni tahrirlash yoki o‘chirish" title={m.canEdit ? "Tahrirlash yoki o‘chirish" : "O‘chirish"}><MoreHorizontal size={16} /></button>
      )}
    </span>
  );

  if (m.kind === "order" && order) {
    return (
      <li id={anchor} className={`sc-msg is-card ${mine ? "is-mine" : "is-theirs"}`}>
        <OrderCard order={order} side={side} />
        {meta}
      </li>
    );
  }

  if (m.kind === "requisites" && m.requisites) {
    const r = m.requisites;
    return (
      <li id={anchor} className={`sc-msg is-card ${mine ? "is-mine" : "is-theirs"}`}>
        <section className="sc-req" aria-label="To‘lov rekvizitlari">
          <header><span><CreditCard size={16} /></span><strong>To‘lov rekvizitlari</strong></header>
          {r.bank && <small>{r.bank}</small>}
          <div className="sc-req-account">
            <strong>{r.account}</strong>
            <button type="button" onClick={() => void copyText(r.account.replace(/\s+/g, ""))} aria-label="Hisob raqamini nusxalash"><Copy size={14} />Nusxa</button>
          </div>
          {r.holder && <small>Qabul qiluvchi: {r.holder}</small>}
          {r.amount !== null && (
            <div className="sc-req-amount">
              <strong>Summa: {formatPrice(r.amount)}</strong>
              <button type="button" onClick={() => void copyText(String(r.amount))} aria-label="Summani nusxalash"><Copy size={14} /></button>
            </div>
          )}
          {r.note && <p>{r.note}</p>}
        </section>
        {meta}
      </li>
    );
  }

  const receipt = m.kind === "receipt" ? m.receiptStatus ?? "pending" : null;
  return (
    <li id={anchor} className={`sc-msg ${mine ? "is-mine" : "is-theirs"}${m.kind === "order" ? " is-order" : ""}${m.deleted ? " is-deleted" : ""}${receipt ? ` is-receipt is-${receipt}` : ""}`}>
      {m.kind === "order" && <span className="sc-tag"><ShoppingBag size={13} />Buyurtma</span>}
      {m.bookTitle && <span className="sc-tag"><BookOpen size={13} />{m.bookTitle}</span>}
      {m.imageUrl && (
        <button type="button" className="sc-image" onClick={() => onZoom(m.imageUrl!)} aria-label="Rasmni kattalashtirish">
          <ChatImage src={m.imageUrl} alt={m.body || (receipt ? "To‘lov cheki" : "Yuborilgan rasm")} />
        </button>
      )}
      {m.body && m.kind !== "receipt" && <p>{m.body}</p>}
      {receipt && (
        <span className="sc-receipt">
          {receipt === "pending" ? <Clock size={13} /> : receipt === "approved" ? <Check size={13} /> : <X size={13} />}
          {RECEIPT_LABEL[receipt]}
        </span>
      )}
      {receipt === "pending" && side === "admin" && (
        <span className="sc-receipt-actions">
          <button type="button" className="is-ok" onClick={() => onReview(m, "approve")}><Check size={14} />Tasdiqlash</button>
          <button type="button" onClick={() => onReview(m, "reject")}><X size={14} />Rad etish</button>
        </span>
      )}
      {meta}
    </li>
  );
}

/** O'z xabari ustidagi amallar: matnni tahrirlash (faqat matnli xabar) va o'chirish. */
function MessageSheet({ message, onClose, onChanged }: { message: StoreMessage; onClose: () => void; onChanged: (m: StoreMessage) => void }) {
  const [text, setText] = useState(message.body);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const body = text.trim();

  async function run(action: () => Promise<StoreMessage>, success: string) {
    setBusy(true);
    try {
      onChanged(await action());
      toast.success(success);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <Dialog.Overlay className="sc-sheet-backdrop" />
      <Dialog.Content className="sc-sheet">
        <span className="sc-sheet-grip" aria-hidden />
        <Dialog.Title className="sc-sheet-title">{editing ? "Xabarni tahrirlash" : "Xabar"}</Dialog.Title>
        <Dialog.Description className="sc-sheet-desc">
          {editing ? "O‘zgargan matn suhbatdoshingizga ham ko‘rinadi." : "O‘chirilgan xabar ikkala tomonda ham yo‘qoladi va qayta tiklanmaydi."}
        </Dialog.Description>
        {editing ? (
          <>
            <textarea className="sc-sheet-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={STORE_LIMITS.chatBody} rows={4} aria-label="Xabar matni" disabled={busy} autoFocus />
            <div className="sc-sheet-actions">
              <button type="button" className="sd-btn is-ghost" disabled={busy} onClick={onClose}>Bekor qilish</button>
              <button type="button" className="sd-btn is-primary" disabled={busy || !body || body === message.body} onClick={() => void run(() => editChatMessage(message.id, body), "Xabar tahrirlandi")}>{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
            </div>
          </>
        ) : (
          <div className="sc-sheet-actions">
            {message.canEdit
              ? <button type="button" className="sd-btn is-ghost" disabled={busy} onClick={() => setEditing(true)}><Pencil size={17} />Tahrirlash</button>
              : <button type="button" className="sd-btn is-ghost" disabled={busy} onClick={onClose}>Bekor qilish</button>}
            <button type="button" className="sd-btn is-confirm-danger" disabled={busy} onClick={() => void run(() => deleteChatMessage(message.id), "Xabar o‘chirildi")}><Trash2 size={17} />{busy ? "O‘chirilmoqda…" : "O‘chirish"}</button>
          </div>
        )}
      </Dialog.Content>
    </Dialog.Root>
  );
}

type Props = {
  /** Kim yozmoqda: xaridor oynasida "user", xodim oynasida "admin". */
  side: "user" | "admin";
  /** Xodim oynasida — qaysi xaridor bilan. */
  customerId?: string;
  /** Buyurtma yozishmasi (null — umumiy savollar). */
  orderId: string | null;
  /** Xaridor oynasi, umumiy yozishma: qaysi do'kon bilan (yo'q — asosiy do'kon). */
  shopId?: string | null;
  /** Kitob sahifasidan savol: birinchi xabar shu kitob haqida. */
  book?: { id: string; title: string } | null;
  /** Xodim uchun tezkor javoblar (sozlamalardan). */
  quickReplies?: QuickReply[];
  onNeedLogin?: () => void;
  /** Buyurtma holati o'zgarganda (sarlavha va ro'yxat uchun). */
  onOrder?: (order: StoreOrder) => void;
  /** Xodim oynasi: xaridor ismi, kimga biriktirilgan va hal qilinganmi. */
  onMeta?: (meta: ThreadMeta) => void;
  empty: string;
};

export type ThreadMeta = { name: string; assigneeId: string | null; resolved: boolean };

type Loaded = { messages: StoreMessage[]; order: StoreOrder | null; readId: number };

export default function StoreChatThread({ side, customerId, orderId, shopId = null, book, quickReplies = [], onNeedLogin, onOrder, onMeta, empty }: Props) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const [menu, setMenu] = useState<StoreMessage | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [aboutBook, setAboutBook] = useState(book ?? null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const receiptRef = useRef(false);
  const onOrderRef = useRef(onOrder);
  const onLoginRef = useRef(onNeedLogin);
  const onMetaRef = useRef(onMeta);
  useEffect(() => { onOrderRef.current = onOrder; onLoginRef.current = onNeedLogin; onMetaRef.current = onMeta; });

  // Chek holati va buyurtma o'zgarishi ham ko'rinishi uchun har safar to'liq o'qiladi (yozishma kichik).
  const load = useCallback(() => {
    const request: Promise<Loaded> = side === "admin"
      ? fetchAdminThread(customerId!, 0, orderId).then((res) => {
          onMetaRef.current?.({ name: res.thread.name, assigneeId: res.assigneeId, resolved: res.resolved });
          return res;
        })
      : fetchChat(0, orderId, shopId);
    request
      .then((next) => {
        setData({ messages: next.messages, order: next.order, readId: next.readId });
        if (next.order) onOrderRef.current?.(next.order);
        setError("");
      })
      .catch((e: unknown) => {
        if (e instanceof StoreError && e.status === 401) onLoginRef.current?.();
        setError(e instanceof Error ? e.message : "Yuklanmadi.");
        setData((prev) => prev ?? { messages: [], order: null, readId: 0 });
      });
  }, [side, customerId, orderId, shopId]);

  useEffect(load, [load]);
  useStoreRefresh(load, { match: (c) => side === "user" || (customerId ? c.userIds.includes(customerId) : false) });

  const count = data?.messages.length ?? 0;
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [count]);
  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setZoom(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom]);

  const append = (m: StoreMessage) => setData((d) => (d ? { ...d, messages: d.messages.some((x) => x.id === m.id) ? d.messages : [...d.messages, m] } : d));

  const replace = (m: StoreMessage) => setData((d) => (d ? { ...d, messages: d.messages.map((x) => (x.id === m.id ? m : x)) } : d));

  async function run(action: () => Promise<StoreMessage>) {
    setBusy(true);
    try {
      append(await action());
      return true;
    } catch (e) {
      if (e instanceof StoreError && e.status === 401 && onNeedLogin) onNeedLogin();
      else toast.error(e instanceof Error ? e.message : "Yuborilmadi.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function sendText(text: string) {
    const body = text.trim();
    if (!body || busy) return;
    const ok = await run(() => (side === "admin"
      ? sendAdminReply(customerId!, body, orderId)
      : sendChatMessage(body, { bookId: aboutBook?.id, orderId, shopId })));
    if (ok) { setDraft(""); setAboutBook(null); }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void sendText(draft);
  }

  function pickFile(receipt: boolean) {
    receiptRef.current = receipt;
    fileRef.current?.click();
  }

  async function onFile(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file || busy) return;
    if (!(STORE_CHAT_IMAGE_TYPES as readonly string[]).includes(file.type)) return void toast.error("Faqat JPG, PNG yoki WebP rasm yuboring.");
    const receipt = receiptRef.current;
    const ok = await run(() => (side === "admin" ? sendAdminImage(customerId!, file, orderId) : sendChatImage(file, orderId, receipt, shopId)));
    if (ok && receipt) toast.success("Chek yuborildi — tekshirilgach buyurtma tasdiqlanadi.");
  }

  async function review(m: StoreMessage, decision: "approve" | "reject") {
    let reason = "";
    if (decision === "reject") {
      const answer = window.prompt("Rad etish sababi (xaridorga ko‘rinadi):", "Summa yoki chek mos kelmadi.");
      if (answer === null) return;
      reason = answer;
    }
    setBusy(true);
    try {
      const res = await reviewReceipt(m.id, { decision, reason });
      setData((d) => (d ? { ...d, messages: d.messages.map((x) => (x.id === res.message.id ? res.message : x)), order: res.order ?? d.order } : d));
      if (res.order) onOrderRef.current?.(res.order);
      toast.success(decision === "approve" ? "To‘lov tasdiqlandi" : "Chek rad etildi");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function requisites() {
    if (await run(() => sendRequisites(customerId!, orderId))) toast.success("Rekvizitlar yuborildi");
  }

  const order = data?.order ?? null;
  const setOrder = (o: StoreOrder) => { setData((d) => (d ? { ...d, order: o } : d)); onOrder?.(o); load(); };
  const canCancel = side === "user" && order !== null && buyerCanCancel(order);
  const buyerChips = side === "user"
    ? (order ? ["Yetkazish qachon bo‘ladi?", "Manzilni o‘zgartirmoqchiman"] : ["Kitob bormi?", "Yetkazish narxi qancha?"])
    : [];

  // Kun ajratgichlari bilan ro'yxat.
  const rows: (StoreMessage | { day: string })[] = [];
  let lastDay = "";
  for (const m of data?.messages ?? []) {
    const day = dayOf(m.createdAt);
    if (day !== lastDay) { rows.push({ day }); lastDay = day; }
    rows.push(m);
  }

  return (
    <div className="sc">
      {order && (
        <OrderPanel
          order={order}
          side={side}
          messages={data?.messages ?? []}
          busy={busy}
          onChange={setOrder}
          onReceipt={() => pickFile(true)}
          onCancel={() => setCancelling(true)}
        />
      )}

      <ul className="sc-list" aria-live="polite" aria-label="Yozishma">
        {data === null && <li className="sc-note" role="status">Yuklanmoqda…</li>}
        {error && <li className="sc-note" role="alert">{error}</li>}
        {data?.messages.length === 0 && !error && <li className="sc-note">{empty}</li>}
        {rows.map((r) => ("day" in r
          ? <li key={`d-${r.day}`} className="sc-day"><span>{r.day}</span></li>
          : <Bubble key={r.id} m={r} side={side} order={r.kind === "order" && order?.id === r.orderId ? order : null} mine={r.sender === side} read={r.id <= (data?.readId ?? 0)} onZoom={setZoom} onReview={(m, d) => void review(m, d)} onMenu={setMenu} />))}
      </ul>

      <div className="sc-composer">
        {aboutBook && (
          <p className="sc-about"><BookOpen size={14} />«{aboutBook.title}» haqida yozasiz <button type="button" onClick={() => setAboutBook(null)} aria-label="Kitobni olib tashlash"><X size={14} /></button></p>
        )}
        <div className="sc-chips" role="group" aria-label="Tezkor amallar">
          {canCancel && <button type="button" className="is-accent" disabled={busy} onClick={() => pickFile(true)}><Receipt size={14} />Chek yuborish</button>}
          {canCancel && <button type="button" className="is-danger" disabled={busy} onClick={() => setCancelling(true)}><X size={14} />Bekor qilish</button>}
          {side === "admin" && order?.status !== "cancelled" && <button type="button" className="is-accent" disabled={busy} onClick={() => void requisites()}><CreditCard size={14} />Rekvizit yuborish</button>}
          {side === "admin" && quickReplies.map((q) => <button key={q.id} type="button" disabled={busy} onClick={() => setDraft(q.body)} title={q.body}>{q.title}</button>)}
          {buyerChips.map((text) => <button key={text} type="button" disabled={busy} onClick={() => void sendText(text)}>{text}</button>)}
        </div>
        <form className="sc-form" onSubmit={submit}>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
          <button type="button" className="sc-attach" onClick={() => pickFile(false)} disabled={busy} aria-label="Rasm yuborish" title="Rasm yuborish"><ImagePlus size={21} /></button>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={STORE_LIMITS.chatBody} placeholder={side === "admin" ? "Javob yozing…" : "Xabar yozing…"} aria-label="Xabar matni" autoComplete="off" />
          <button type="submit" className="sc-send" disabled={busy || !draft.trim()} aria-label="Yuborish"><Send size={18} /></button>
        </form>
      </div>
      {/* Oxirgi xabarga o'tish belgisi kompozerdan keyin: kompozer yopishib turgani uchun oxirgi xabar uning ostida qolmaydi. */}
      <div ref={endRef} aria-hidden />

      {cancelling && order && <CancelOrderSheet order={order} onClose={() => setCancelling(false)} onCancelled={setOrder} />}

      {menu && <MessageSheet message={menu} onClose={() => setMenu(null)} onChanged={replace} />}

      {zoom && (
        <div className="sc-zoom" role="dialog" aria-modal="true" aria-label="Rasm" onClick={() => setZoom(null)}>
          <ChatImage src={zoom} alt="Kattalashtirilgan rasm" />
        </div>
      )}
    </div>
  );
}
