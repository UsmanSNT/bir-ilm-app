"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { setAdminOrderStatus } from "@/lib/api/store-client";
import { ORDER_PROGRESS, ORDER_STATUS_LABELS, type OrderStatus, type StoreOrder } from "@/shared/contract";

const PROGRESS: readonly OrderStatus[] = ORDER_PROGRESS;
/** Bosqich yorliqlari qisqa: to'rt ustun 360px ekranda ham bir-birining ustiga tushmaydi. */
const STEP_LABELS: Partial<Record<OrderStatus, string>> = { confirmed: "To‘landi", preparing: "Tayyorlash", shipped: "Yo‘lda", delivered: "Yetkazildi" };

/** Buyurtma jarayoni: Qabul qilindi → Tayyorlanmoqda → Yuborildi → Yetkazildi. Bekor bo'lsa — alohida belgi. */
export function OrderProgress({ status }: { status: OrderStatus }) {
  if (status === "cancelled") {
    return <p className="op-cancelled" role="status"><X size={14} aria-hidden="true" /> Buyurtma bekor qilindi</p>;
  }
  const current = PROGRESS.indexOf(status);
  return (
    <div className="op">
      {status === "new" && <p className="op-note">Buyurtma qabul qilinishini kutmoqda.</p>}
      <ol className="op-steps" aria-label="Buyurtma jarayoni">
        {PROGRESS.map((step, i) => (
          <li key={step} className={`op-step${i <= current ? " is-done" : ""}`} aria-current={i === current ? "step" : undefined}>
            <span className="op-dot">{i <= current ? <Check size={12} aria-hidden="true" /> : i + 1}</span>
            <span className="op-label" title={ORDER_STATUS_LABELS[step]}>{STEP_LABELS[step] ?? ORDER_STATUS_LABELS[step]}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Keyingi bosqich (admin): yangi → to'lov tasdiqlandi → tayyorlanmoqda → yo'lga chiqdi → yetkazildi. */
export const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = { new: "confirmed", confirmed: "preparing", preparing: "shipped", shipped: "delivered" };
const NEXT_LABEL: Partial<Record<OrderStatus, string>> = {
  new: "To‘lovni tasdiqlash",
  confirmed: "Tayyorlashni boshlash",
  preparing: "Yuborildi deb belgilash",
  shipped: "Yetkazildi deb belgilash",
};
/** Chat panelidagi qisqa tugma nomi (bir bosishda keyingi bosqich). */
export const NEXT_SHORT: Partial<Record<OrderStatus, string>> = { confirmed: "Tayyorlash", preparing: "Yuborildi", shipped: "Yetkazildi" };

/** Holatni o'zgartiradi va natijani bildiradi; xato bo'lsa null. Har bir o'zgarish xaridorning buyurtma chatiga tushadi. */
export async function changeOrderStatus(order: StoreOrder, status: OrderStatus): Promise<StoreOrder | null> {
  try {
    const updated = await setAdminOrderStatus(order.id, status);
    toast.success(`Holat: ${ORDER_STATUS_LABELS[status]}`);
    return updated;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Holat o‘zgarmadi.");
    return null;
  }
}

/** Admin: keyingi bosqichga o'tkazish, bekor qilish va qayta ochish. */
export function OrderStatusActions({ order, onChange }: { order: StoreOrder; onChange: (updated: StoreOrder) => void }) {
  const [busy, setBusy] = useState(false);
  const next = NEXT_STATUS[order.status];

  async function set(status: OrderStatus) {
    setBusy(true);
    const updated = await changeOrderStatus(order, status);
    setBusy(false);
    if (updated) onChange(updated);
  }

  return (
    <div className="os-actions">
      {next && <button type="button" className="os-next" disabled={busy} onClick={() => void set(next)}>{NEXT_LABEL[order.status]}</button>}
      {order.status === "cancelled" && <button type="button" className="os-reopen" disabled={busy} onClick={() => void set("confirmed")}>Qayta ochish</button>}
      {order.status !== "cancelled" && order.status !== "delivered" && (
        <button type="button" className="os-cancel" disabled={busy} onClick={() => window.confirm(`${order.name} buyurtmasi bekor qilinsinmi? Kitoblar omborga qaytariladi.`) && void set("cancelled")}>Bekor qilish</button>
      )}
    </div>
  );
}
