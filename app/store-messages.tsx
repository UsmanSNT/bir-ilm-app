"use client";

/** Xaridorning yozishmalari: AI maslahatchi, «Umumiy savollar» va har bir buyurtma alohida qator. */
import { MessageCircle, ShoppingBag, Sparkles } from "lucide-react";
import { formatPrice, ORDER_STATUS_BUYER_LABELS, type StoreInbox, type StoreInboxItem, type StorePublicSettings } from "@/shared/contract";
import { Loading, shortTime, TopBar } from "./store-kit";

export default function StoreMessages({ inbox, settings, onBack, onOpen, onAi }: {
  inbox: StoreInbox | null;
  settings: StorePublicSettings | null;
  onBack: () => void;
  onOpen: (item: StoreInboxItem) => void;
  onAi: () => void;
}) {
  return (
    <>
      <TopBar
        onBack={onBack}
        title="Xabarlar"
        sub={settings ? (settings.open ? "Operator onlayn" : `Operator ${settings.workStart}–${settings.workEnd} da javob beradi`) : undefined}
      />
      <ul className="sd-inbox" aria-label="Yozishmalar">
        <li>
          <button type="button" className="sd-inbox-row is-ai" onClick={onAi}>
            <span className="sd-inbox-icon"><Sparkles size={19} /></span>
            <span className="sd-inbox-body"><strong>AI maslahatchi</strong><em>Kitob tanlashda yordam beradi, kerak bo‘lsa operatorga ulaydi</em></span>
          </button>
        </li>
        {!inbox ? <li><Loading /></li> : inbox.items.map((item) => {
          const general = item.kind === "general" || !item.order;
          return (
            <li key={item.key}>
              <button type="button" className={`sd-inbox-row${item.unread ? " has-unread" : ""}`} onClick={() => onOpen(item)}>
                <span className={`sd-inbox-icon${general ? " is-brand" : ""}`}>{general ? <MessageCircle size={19} /> : <ShoppingBag size={19} />}</span>
                <span className="sd-inbox-body">
                  <strong>{general ? item.shopName : `Buyurtma № ${item.order!.id}`}</strong>
                  <small>{general ? "Do‘kon operatori bilan umumiy savollar" : `${item.shopName} · ${ORDER_STATUS_BUYER_LABELS[item.order!.status]} · ${formatPrice(item.order!.total)}`}</small>
                  <em>{item.preview || "Hali xabar yo‘q"}</em>
                </span>
                <span className="sd-inbox-meta">
                  {item.lastAt && <time dateTime={item.lastAt}>{shortTime(item.lastAt)}</time>}
                  {item.unread > 0 && <b aria-label={`${item.unread} ta yangi xabar`}>{item.unread}</b>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
