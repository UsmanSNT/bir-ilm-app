"use client";

/**
 * Buyurtma yozishmasining bloklari:
 * - `OrderCard` — buyurtma xabari tuzilmali ko'rinishda: kimdan, nima, nechta, qanchadan, jami, manzil;
 * - `OrderPanel` — chat tepasidagi holat qatori: holat, summa va keyingi qadam (xodim uchun — bir bosishda keyingi bosqich);
 * - `CancelOrderSheet` — xaridor to'lovdan oldin buyurtmani sabab bilan bekor qiladi.
 */
import { useId, useState } from "react";
import { Dialog } from "radix-ui";
import { ChevronDown, Copy, MapPin, Phone, Receipt, Send, ShoppingBag, Store, X } from "lucide-react";
import { toast } from "sonner";
import { cancelOrder } from "@/lib/api/store-client";
import {
  CANCEL_REASONS,
  DELIVERY_LABELS,
  formatPrice,
  ORDER_STATUS_BUYER_LABELS,
  ORDER_STATUS_LABELS,
  type StoreMessage,
  type StoreOrder,
} from "@/shared/contract";
import { changeOrderStatus, NEXT_SHORT, NEXT_STATUS, OrderProgress, OrderStatusActions } from "./order-status";

type Side = "user" | "admin";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Nusxalandi");
  } catch {
    toast.error("Nusxalab bo‘lmadi — qo‘lda belgilang.");
  }
}

const bookCount = (order: Pick<StoreOrder, "lines">) => order.lines.reduce((n, l) => n + l.qty, 0);

/** Xaridor to'lovdan oldin (chek yuborilmagan bo'lsa) o'zi bekor qila oladi; qolgan holatda — do'kon orqali. */
export const buyerCanCancel = (order: Pick<StoreOrder, "status" | "receiptPending">) => order.status === "new" && !order.receiptPending;

// ── Buyurtma kartasi ────────────────────────────────────────────────

/** Buyurtma xabari: xodim bir qarashda kimdan, nima, nechta, qanchadan, jami va qayerga ekanini ko'radi. */
export function OrderCard({ order, side }: { order: StoreOrder; side: Side }) {
  const admin = side === "admin";
  const subtotal = order.lines.reduce((n, l) => n + l.qty * l.price, 0);
  const pickup = order.delivery === "pickup";
  const phoneHref = `tel:${order.phone.replace(/[^\d+]/g, "")}`;
  return (
    <article className="sc-oc" aria-label={`Buyurtma ${order.id}`}>
      <header className="sc-oc-head">
        <span className="sc-oc-icon" aria-hidden><ShoppingBag size={18} /></span>
        <span className="sc-oc-title">
          <strong>{admin ? "Yangi buyurtma" : "Buyurtmangiz"}</strong>
          <small>№ {order.id}</small>
        </span>
        <strong className="sc-oc-total">{formatPrice(order.total)}</strong>
      </header>

      <section className="sc-oc-sec" aria-label={admin ? "Kimdan" : "Qabul qiluvchi"}>
        <h3>{admin ? "Kimdan" : "Qabul qiluvchi"}</h3>
        <p className="sc-oc-name">{order.name}</p>
        <p className="sc-oc-contacts">
          {admin
            ? <a href={phoneHref}><Phone size={13} aria-hidden />{order.phone}</a>
            : <span><Phone size={13} aria-hidden />{order.phone}</span>}
          {order.telegram && (admin
            ? <a href={`https://t.me/${encodeURIComponent(order.telegram)}`} target="_blank" rel="noopener noreferrer"><Send size={13} aria-hidden />@{order.telegram}</a>
            : <span><Send size={13} aria-hidden />@{order.telegram}</span>)}
        </p>
      </section>

      <section className="sc-oc-sec" aria-label="Kitoblar">
        <h3>Kitoblar · {bookCount(order)} ta</h3>
        <ol className="sc-oc-lines">
          {order.lines.map((l) => (
            <li key={l.bookId}>
              <span className="sc-oc-line-title">{l.title}</span>
              <span className="sc-oc-line-calc">{l.qty} ta × {formatPrice(l.price)}</span>
              <strong>{formatPrice(l.qty * l.price)}</strong>
            </li>
          ))}
        </ol>
      </section>

      <dl className="sc-oc-sum">
        <div><dt>Kitoblar</dt><dd>{formatPrice(subtotal)}</dd></div>
        <div><dt>Yetkazish</dt><dd>{pickup ? "O‘zi olib ketadi" : order.deliveryFee > 0 ? formatPrice(order.deliveryFee) : "Bepul"}</dd></div>
        <div className="is-total"><dt>Jami</dt><dd>{formatPrice(order.total)}</dd></div>
      </dl>

      <section className="sc-oc-sec" aria-label={pickup ? "Olib ketish joyi" : "Manzil"}>
        <h3>{pickup ? "Olib ketish" : `Manzil · ${DELIVERY_LABELS.post}`}</h3>
        <div className="sc-oc-addr">
          {pickup ? <Store size={15} aria-hidden /> : <MapPin size={15} aria-hidden />}
          <p>{pickup ? DELIVERY_LABELS.pickup : order.address}</p>
          {admin && !pickup && order.address && (
            <button type="button" onClick={() => void copyText(order.address)} aria-label="Manzilni nusxalash" title="Manzilni nusxalash"><Copy size={14} /></button>
          )}
        </div>
      </section>

      {order.note && (
        <section className="sc-oc-sec" aria-label="Izoh">
          <h3>Izoh</h3>
          <p className="sc-oc-note">{order.note}</p>
        </section>
      )}
    </article>
  );
}

// ── Holat paneli ────────────────────────────────────────────────────

type Tone = "wait" | "act" | "ok" | "off";

/** Keyingi qadam: kim nima qilishi kerakligi (holat, rekvizit va chek holatidan). */
export function orderStep(order: StoreOrder, side: Side, messages: readonly StoreMessage[]): { text: string; tone: Tone } {
  let requisites = false;
  let lastReceipt: StoreMessage["receiptStatus"] = null;
  for (const m of messages) {
    if (m.kind === "requisites") requisites = true;
    if (m.kind === "receipt") lastReceipt = m.receiptStatus ?? "pending";
  }
  const admin = side === "admin";
  switch (order.status) {
    case "new":
      if (order.receiptPending) return admin ? { text: "Chek keldi: tekshirib, tasdiqlang yoki rad eting.", tone: "act" } : { text: "Chek tekshirilmoqda. Tasdiqlangach, buyurtma tayyorlanadi.", tone: "wait" };
      if (lastReceipt === "rejected") return admin ? { text: "Chek rad etilgan: xaridor yangisini yuborishi kutilmoqda.", tone: "wait" } : { text: "Chek rad etildi. To‘g‘ri chekni qayta yuboring.", tone: "act" };
      if (!requisites) return admin ? { text: "To‘lov rekvizitlarini yuboring.", tone: "act" } : { text: "Do‘kon to‘lov rekvizitlarini yuboradi.", tone: "wait" };
      return admin ? { text: "Xaridorning to‘lovi va cheki kutilmoqda.", tone: "wait" } : { text: "Rekvizit bo‘yicha to‘lang va chek rasmini yuboring.", tone: "act" };
    case "confirmed":
      return admin ? { text: "To‘lov olindi. Kitoblarni tayyorlashni boshlang.", tone: "act" } : { text: "To‘lov tasdiqlandi. Buyurtma tayyorlanadi.", tone: "ok" };
    case "preparing":
      return admin ? { text: "Tayyor bo‘lgach, «Yuborildi» deb belgilang.", tone: "act" } : { text: "Buyurtmangiz tayyorlanmoqda.", tone: "ok" };
    case "shipped":
      return admin ? { text: "Yetib borgach, «Yetkazildi» deb belgilang.", tone: "act" } : { text: "Buyurtmangiz yo‘lga chiqdi.", tone: "ok" };
    case "delivered":
      return { text: admin ? "Buyurtma yakunlandi." : "Buyurtma yetkazildi. Rahmat!", tone: "ok" };
    case "cancelled":
      return { text: admin ? "Bekor qilingan, kitoblar omborga qaytarilgan." : "Buyurtma bekor qilingan.", tone: "off" };
  }
}

/** Kutilayotgan chek xabari (xodim panelidan unga o'tish uchun). */
function pendingReceiptId(messages: readonly StoreMessage[]): number | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.kind === "receipt" && (m.receiptStatus ?? "pending") === "pending") return m.id;
  }
  return null;
}

export const messageAnchor = (id: number) => `sc-m-${id}`;

/**
 * Chat tepasida yopishib turadigan holat qatori: holat, jami va keyingi qadam.
 * Ochilganda — jarayon bosqichlari va amallar (xodim: holatni o'zgartirish; xaridor: chek yuborish yoki bekor qilish).
 */
export function OrderPanel({ order, side, messages, busy, onChange, onReceipt, onCancel }: {
  order: StoreOrder;
  side: Side;
  messages: readonly StoreMessage[];
  busy: boolean;
  onChange: (order: StoreOrder) => void;
  onReceipt: () => void;
  onCancel: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const bodyId = useId();
  const admin = side === "admin";
  const step = orderStep(order, side, messages);
  const receiptId = admin && order.receiptPending ? pendingReceiptId(messages) : null;
  const next = admin ? NEXT_STATUS[order.status] : undefined;
  const quick = next ? NEXT_SHORT[order.status] : undefined;

  async function advance() {
    if (!next) return;
    setSaving(true);
    const updated = await changeOrderStatus(order, next);
    setSaving(false);
    if (updated) onChange(updated);
  }

  const showReceipt = () => {
    if (receiptId === null) return;
    document.getElementById(messageAnchor(receiptId))?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <section className={`sc-op is-${step.tone}`} data-status={order.status} aria-label="Buyurtma holati">
      <div className="sc-op-bar">
        <button type="button" className="sc-op-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={bodyId}>
          <span className="sc-op-icon" aria-hidden><Receipt size={17} /></span>
          <span className="sc-op-text">
            <strong>{(admin ? ORDER_STATUS_LABELS : ORDER_STATUS_BUYER_LABELS)[order.status]}<span> · {formatPrice(order.total)}</span></strong>
            <small>{step.text}</small>
          </span>
          <ChevronDown size={18} className="sc-op-chev" aria-hidden />
        </button>
        {receiptId !== null && <button type="button" className="sc-op-cta" onClick={showReceipt}>Chekni ko‘rish</button>}
        {receiptId === null && quick && <button type="button" className="sc-op-cta" disabled={saving} onClick={() => void advance()}>{quick}</button>}
      </div>

      {open && (
        <div className="sc-op-body" id={bodyId}>
          <OrderProgress status={order.status} />
          {admin ? <OrderStatusActions order={order} onChange={onChange} /> : (
            buyerCanCancel(order) ? (
              <div className="sc-op-actions">
                <button type="button" className="sd-btn is-small is-primary" disabled={busy} onClick={onReceipt}><Receipt size={15} />Chek yuborish</button>
                <button type="button" className="sd-btn is-small is-ghost is-danger" disabled={busy} onClick={onCancel}><X size={15} />Bekor qilish</button>
              </div>
            ) : order.status !== "cancelled" && order.status !== "delivered" && (
              <p className="sc-op-note">{order.receiptPending ? "Chek yuborilgan." : "To‘lov tasdiqlangan."} Bekor qilish kerak bo‘lsa, shu yerda do‘konga yozing.</p>
            )
          )}
        </div>
      )}
    </section>
  );
}

// ── Bekor qilish oynasi ─────────────────────────────────────────────

/** Xaridor: to'lovdan oldin bekor qilish. Sabab ixtiyoriy — tayyor variantlardan yoki o'zi yozadi; xodimga xabar boradi. */
export function CancelOrderSheet({ order, onClose, onCancelled }: { order: StoreOrder; onClose: () => void; onCancelled: (order: StoreOrder) => void }) {
  const [reason, setReason] = useState("");
  const [custom, setCustom] = useState(false);
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      const updated = await cancelOrder(order.id, custom ? other.trim() : reason);
      toast.success("Buyurtma bekor qilindi");
      onCancelled(updated);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Bekor qilinmadi.");
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <Dialog.Overlay className="sc-sheet-backdrop" />
      <Dialog.Content className="sc-sheet">
        <span className="sc-sheet-grip" aria-hidden />
        <Dialog.Title className="sc-sheet-title">Buyurtmani bekor qilasizmi?</Dialog.Title>
        <Dialog.Description className="sc-sheet-desc">
          № {order.id} · {bookCount(order)} ta kitob · {formatPrice(order.total)}. To‘lov hali qilinmagan — hech narsa yechilmaydi.
        </Dialog.Description>

        <div className="sc-sheet-reasons" role="group" aria-label="Sababi (ixtiyoriy)">
          <p>Sababi <small>(ixtiyoriy)</small></p>
          {CANCEL_REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={!custom && reason === r} disabled={busy} onClick={() => { setCustom(false); setReason((v) => (v === r ? "" : r)); }}>{r}</button>
          ))}
          <button type="button" aria-pressed={custom} disabled={busy} onClick={() => setCustom((v) => !v)}>Boshqa sabab</button>
        </div>
        {custom && (
          <textarea
            className="sc-sheet-input"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            maxLength={200}
            rows={2}
            placeholder="Sababni qisqa yozing"
            aria-label="Boshqa sabab"
            disabled={busy}
            autoFocus
          />
        )}

        <div className="sc-sheet-actions">
          <Dialog.Close asChild><button type="button" className="sd-btn is-ghost" disabled={busy}>Yo‘q, qolsin</button></Dialog.Close>
          <button type="button" className="sd-btn is-confirm-danger" disabled={busy} onClick={() => void confirm()}>{busy ? "Bekor qilinmoqda…" : "Ha, bekor qilish"}</button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
