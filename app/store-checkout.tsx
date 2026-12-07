"use client";

/** Savat, rasmiylashtirish (yetkazish usuli, manzil, aloqa) va buyurtma qabul qilingan ekran. */
import { FormEvent, useEffect, useState } from "react";
import { Check, MapPin, MessageCircle, Minus, Plus, ShoppingBag, Store, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { addAddress, fetchAddresses, fetchStoreProfile, newOrderId, placeOrder, StoreError, useCart } from "@/lib/api/store-client";
import {
  DELIVERY_LABELS,
  deliveryFeeFor,
  formatPrice,
  normalizePhone,
  normalizeTelegram,
  PHONE_PATTERN,
  priceOf,
  STORE_LIMITS,
  TELEGRAM_PATTERN,
  type OrderDelivery,
  type StoreAddress,
  type StoreBook,
  type StoreOrder,
  type StorePublicSettings,
} from "@/shared/contract";
import { BookCover } from "./store-ui";
import { Card, Empty, Label, Loading, Price, Segmented, StockNote, TopBar } from "./store-kit";

export type Cart = ReturnType<typeof useCart>;

/** Jami: kitoblar, chegirma, yetkazish (usulga qarab) va umumiy summa. */
export function Totals({ cart, settings, delivery }: { cart: Cart; settings: StorePublicSettings | null; delivery: OrderDelivery }) {
  const fee = settings ? deliveryFeeFor(settings, cart.total, delivery) : null;
  const toFree = settings && delivery === "post" && settings.freeDeliveryFrom > 0 && fee ? settings.freeDeliveryFrom - cart.total : 0;
  return (
    <Card className="sd-totals" label="Jami">
      <dl>
        <div><dt>Kitoblar ({cart.count})</dt><dd>{formatPrice(cart.total + cart.saved)}</dd></div>
        {cart.saved > 0 && <div className="is-saved"><dt>Chegirma</dt><dd>−{formatPrice(cart.saved)}</dd></div>}
        <div><dt>Yetkazish</dt><dd>{fee === null ? "—" : fee === 0 ? "Bepul" : formatPrice(fee)}</dd></div>
        <div className="is-sum"><dt>Jami</dt><dd>{formatPrice(cart.total + (fee ?? 0))}</dd></div>
      </dl>
      {toFree > 0 && <p className="sd-hint"><Truck size={15} />Yana {formatPrice(toFree)} lik kitob qo‘shsangiz, yetkazish bepul.</p>}
    </Card>
  );
}

export function CartScreen({ cart, settings, onBack, onCheckout, onOpen, onCatalog }: {
  cart: Cart; settings: StorePublicSettings | null; onBack: () => void; onCheckout: () => void; onOpen: (book: StoreBook) => void; onCatalog: () => void;
}) {
  const blocked = cart.items.some(({ book, qty }) => book.stock !== null && qty > book.stock);
  return (
    <>
      <TopBar onBack={onBack} title="Savat" sub={cart.count ? `${cart.count} ta kitob` : undefined} />
      {!cart.ready ? <Loading /> : !cart.items.length ? (
        <Empty icon={ShoppingBag} title="Savat bo‘sh" text="Yoqqan kitobni savatga qo‘shing — shu yerda yig‘iladi." action={<button type="button" className="sd-btn is-primary" onClick={onCatalog}>Katalogga o‘tish</button>} />
      ) : (
        <div className="sd-stack">
          <ul className="sd-list">
            {cart.items.map(({ book, qty }) => {
              const limit = cart.limitOf(book.id);
              return (
                <li key={book.id} className="sd-line">
                  <button type="button" className="sd-line-cover" onClick={() => onOpen(book)} aria-label={`${book.title} haqida`}><BookCover book={book} size="sm" /></button>
                  <div className="sd-line-info">
                    <button type="button" className="sd-line-title" onClick={() => onOpen(book)}>{book.title}</button>
                    <span className="sd-muted">{book.author}</span>
                    <Price book={book} size="sm" />
                    <StockNote stock={book.stock} />
                  </div>
                  <div className="sd-line-side">
                    <strong>{formatPrice(priceOf(book) * qty)}</strong>
                    <div className="sd-qty">
                      <button type="button" aria-label="Kamaytirish" onClick={() => cart.setQty(book.id, qty - 1)}>{qty === 1 ? <Trash2 size={15} /> : <Minus size={15} />}</button>
                      <span aria-live="polite">{qty}</span>
                      <button type="button" aria-label="Ko‘paytirish" disabled={qty >= limit} onClick={() => cart.setQty(book.id, qty + 1)}><Plus size={15} /></button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <Totals cart={cart} settings={settings} delivery="post" />
          {blocked && <p className="sd-error" role="alert">Ba’zi kitoblar omborda kamaydi — sonini kamaytiring.</p>}
          <button type="button" className="sd-btn is-primary is-block" disabled={blocked} onClick={onCheckout}>Rasmiylashtirish · {formatPrice(cart.total)}</button>
        </div>
      )}
    </>
  );
}

type Form = { name: string; phone: string; telegram: string; address: string; note: string };
const NEW_ADDRESS = -1;

export function CheckoutScreen({ cart, settings, signedIn, defaultName, onLogin, onBack, onPlaced }: {
  cart: Cart; settings: StorePublicSettings | null; signedIn: boolean; defaultName: string;
  onLogin: () => void; onBack: () => void; onPlaced: (order: StoreOrder) => void;
}) {
  const [form, setForm] = useState<Form>({ name: defaultName === "Kitobxon" ? "" : defaultName, phone: "", telegram: "", address: "", note: "" });
  const [delivery, setDelivery] = useState<OrderDelivery>("post");
  const [addresses, setAddresses] = useState<StoreAddress[] | null>(null);
  const [picked, setPicked] = useState<number>(NEW_ADDRESS);
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  // Qayta urinishda bir xil raqam yuboriladi — buyurtma ikki marta yozilmaydi.
  const [orderId] = useState(newOrderId);
  const set = (key: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  // Do'kon profili va manzillari: bo'sh maydonlar oldindan to'ldiriladi (yozilganini o'chirmaydi).
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    fetchStoreProfile().then((p) => {
      if (alive) setForm((f) => ({ ...f, name: f.name || p.name, phone: f.phone || p.phone, telegram: f.telegram || p.telegram }));
    }).catch(() => undefined);
    fetchAddresses().then((items) => {
      if (!alive) return;
      setAddresses(items);
      const first = items.find((a) => a.isDefault) ?? items[0];
      if (first) setPicked(first.id);
    }).catch(() => { if (alive) setAddresses([]); });
    return () => { alive = false; };
  }, [signedIn]);

  if (!cart.items.length) return <><TopBar onBack={onBack} title="Rasmiylashtirish" /><Empty icon={ShoppingBag} title="Savat bo‘sh" action={<button type="button" className="sd-btn is-ghost" onClick={onBack}>Savatga qaytish</button>} /></>;
  if (!signedIn) {
    return (
      <>
        <TopBar onBack={onBack} title="Rasmiylashtirish" />
        <Empty icon={ShoppingBag} title="Buyurtma uchun kiring" text="Savatingiz saqlanadi — kirgandan keyin shu yerdan davom etasiz." action={<button type="button" className="sd-btn is-primary" onClick={onLogin}>Kirish</button>} />
      </>
    );
  }

  const pickup = delivery === "pickup";
  const savedAddress = addresses?.find((a) => a.id === picked) ?? null;
  const address = pickup ? "" : savedAddress ? savedAddress.address : form.address.trim();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const phone = normalizePhone(form.phone);
    const telegram = normalizeTelegram(form.telegram);
    const next: Partial<Record<keyof Form, string>> = {};
    if (form.name.trim().length < 2) next.name = "Ismingizni yozing";
    if (!PHONE_PATTERN.test(phone)) next.phone = "Telefon +998… yoki +82… (Koreya) ko‘rinishida bo‘lsin";
    if (telegram && !TELEGRAM_PATTERN.test(telegram)) next.telegram = "Telegram nomi: @nom (5–32 belgi)";
    if (!pickup && address.length < 8) next.address = "Manzilni to‘liqroq yozing";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await cart.commit();
      const order = await placeOrder({ id: orderId, name: form.name.trim(), phone, telegram, address, note: form.note.trim(), payment: "chat", delivery });
      if (!pickup && !savedAddress && remember) await addAddress({ label: "", address, isDefault: !addresses?.length }).catch(() => undefined);
      cart.clear();
      onPlaced(order);
    } catch (error) {
      if (error instanceof StoreError && error.status === 401) onLogin();
      else toast.error(error instanceof Error ? error.message : "Buyurtma saqlanmadi.");
    } finally {
      setBusy(false);
    }
  };

  const field = (key: keyof Form, label: string, props: { autoComplete?: string; placeholder?: string; max?: number; inputMode?: "tel" } = {}) => (
    <div className="sd-field" key={key}>
      <label htmlFor={`co-${key}`}>{label}</label>
      <input id={`co-${key}`} autoComplete={props.autoComplete ?? "off"} placeholder={props.placeholder} inputMode={props.inputMode} value={form[key]} onChange={set(key)} maxLength={props.max} aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `co-${key}-err` : undefined} />
      {errors[key] && <small id={`co-${key}-err`} role="alert">{errors[key]}</small>}
    </div>
  );

  return (
    <>
      <TopBar onBack={onBack} title="Rasmiylashtirish" />
      <form className="sd-stack" onSubmit={(e) => void submit(e)} noValidate>
        <Label>Yetkazish usuli</Label>
        {settings?.pickupEnabled ? (
          <Segmented label="Yetkazish usuli" value={delivery} onChange={setDelivery} options={[["post", <><Truck size={16} />{DELIVERY_LABELS.post}</>], ["pickup", <><Store size={16} />{DELIVERY_LABELS.pickup}</>]]} />
        ) : (
          <Card className="sd-pad"><p className="sd-muted"><Truck size={15} /> {DELIVERY_LABELS.post}{settings?.deliveryDays ? ` · ${settings.deliveryDays}` : ""}</p></Card>
        )}
        {pickup ? (
          <Card className="sd-pad" label="Olib ketish manzili">
            <p className="sd-addr"><MapPin size={17} />{settings?.pickupAddress || "Manzilni operator chatda aytadi."}</p>
            <p className="sd-muted">Ish vaqti: {settings?.workStart}–{settings?.workEnd}</p>
          </Card>
        ) : (
          <>
            <Label>Manzil</Label>
            <Card className="sd-radio-list" label="Manzil">
              {addresses === null ? <Loading /> : addresses.map((a) => (
                <label key={a.id} className="sd-radio">
                  <input type="radio" name="address" checked={picked === a.id} onChange={() => setPicked(a.id)} />
                  <span><strong>{a.label || (a.isDefault ? "Asosiy manzil" : "Manzil")}</strong><small>{a.address}</small></span>
                </label>
              ))}
              <label className="sd-radio">
                <input type="radio" name="address" checked={picked === NEW_ADDRESS} onChange={() => setPicked(NEW_ADDRESS)} />
                <span><strong>Yangi manzil</strong></span>
              </label>
              {picked === NEW_ADDRESS && (
                <div className="sd-radio-extra">
                  <textarea aria-label="Yangi manzil" rows={3} maxLength={STORE_LIMITS.address} placeholder="Shahar, ko‘cha, uy, pochta indeksi" value={form.address} onChange={set("address")} aria-invalid={Boolean(errors.address)} />
                  {errors.address && <small className="sd-error" role="alert">{errors.address}</small>}
                  <label className="sd-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Manzillarimga saqlash</label>
                </div>
              )}
            </Card>
          </>
        )}

        <Label>Aloqa</Label>
        <Card className="sd-pad">
          {field("name", "Ism", { autoComplete: "name", max: STORE_LIMITS.name })}
          {field("phone", "Telefon", { autoComplete: "tel", inputMode: "tel", placeholder: "+998 90 123 45 67 yoki +82 10 1234 5678", max: 24 })}
          {field("telegram", "Telegram (ixtiyoriy)", { placeholder: "@foydalanuvchi_nomi", max: 40 })}
          {field("note", "Izoh (ixtiyoriy)", { max: STORE_LIMITS.note })}
        </Card>

        <Label>To‘lov</Label>
        <Card className="sd-pad"><p className="sd-muted">Buyurtmadan keyin chatda to‘lov rekvizitlari keladi. To‘lagach, chek rasmini o‘sha chatga yuborasiz — tekshirilgach buyurtma tasdiqlanadi.</p></Card>

        <Totals cart={cart} settings={settings} delivery={delivery} />
        <button type="submit" className="sd-btn is-primary is-block" disabled={busy}>{busy ? "Saqlanmoqda…" : "Buyurtmani tasdiqlash"}</button>
      </form>
    </>
  );
}

export function PlacedScreen({ order, onChat, onOrders }: { order: StoreOrder; onChat: () => void; onOrders: () => void }) {
  return (
    <div className="sd-placed">
      <span className="sd-placed-mark"><Check size={32} /></span>
      <h2>Buyurtma qabul qilindi</h2>
      <p className="sd-muted">№ {order.id}</p>
      <strong className="sd-placed-sum">{formatPrice(order.total)}</strong>
      {order.deliveryFee > 0 && <p className="sd-muted">Shundan yetkazish: {formatPrice(order.deliveryFee)}</p>}
      <p>Chatda to‘lov rekvizitlari keladi. To‘lagach, chek rasmini shu chatga yuboring.</p>
      <div className="sd-actions">
        <button type="button" className="sd-btn is-ghost" onClick={onOrders}>Buyurtmalarim</button>
        <button type="button" className="sd-btn is-primary" onClick={onChat}><MessageCircle size={17} />Chatga o‘tish</button>
      </div>
    </div>
  );
}
