"use client";

/** Market umumiy ko'rinishi: diqqat talab qiladigan ishlar, umumiy savdo va do'konlar nazorati. */
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Flag, MessageCircle, Store } from "lucide-react";
import { fetchAdminOverview } from "@/lib/api/admin-center-client";
import { formatPrice, SHOP_STATUS_LABELS, STATS_PERIOD_LABELS, STATS_PERIODS, type AdminOverview as Overview, type MarketShopRow, type StatsPeriod } from "@/shared/contract";
import { AdminDelta, formatNumber } from "./admin-chart";
import { AdminTabs, errorText } from "./admin-kit";
import type { AdminPage } from "./admin-center";
import { ShopMark } from "./store-market";
import StoreStats from "./store-stats";

export default function AdminOverview({ onOpen }: { onOpen: (page: AdminPage) => void }) {
  const [period, setPeriod] = useState<StatsPeriod>("month");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [shop, setShop] = useState<MarketShopRow | null>(null);
  useEffect(() => {
    let alive = true;
    fetchAdminOverview(period)
      .then((next) => { if (alive) { setData(next); setError(""); } })
      .catch((e: unknown) => { if (alive) setError(errorText(e)); });
    return () => { alive = false; };
  }, [period]);

  if (shop) {
    return (
      <>
        <div className="admin-shop-head">
          <button type="button" className="admin-btn" onClick={() => setShop(null)}><ChevronLeft size={15} aria-hidden="true" />Do‘konlar</button>
          <ShopMark shop={shop} size={34} />
          <h2>{shop.name}</h2>
        </div>
        <StoreStats key={shop.id} shopId={shop.id} />
      </>
    );
  }
  const waiting = data?.shops.reduce((sum, s) => sum + s.waiting, 0) ?? 0;
  const max = Math.max(1, ...(data?.shops.map((s) => s.revenue) ?? []));
  return (
    <div className="admin-panel">
      {error && <p className="admin-error" role="alert">{error}</p>}
      {!data && !error && <p className="admin-empty">Yuklanmoqda…</p>}
      {data && (
        <>
          <div className="admin-todo">
            <button type="button" className={data.counts.pendingShops ? "is-new" : ""} onClick={() => onOpen("shops")}><Store size={18} aria-hidden="true" /><b>{data.counts.pendingShops}</b><span>do‘kon ochish so‘rovi</span></button>
            <button type="button" className={data.counts.shopAppeals ? "is-new" : ""} onClick={() => onOpen("shop-appeals")}><Flag size={18} aria-hidden="true" /><b>{data.counts.shopAppeals}</b><span>do‘konlar haqida shikoyat va murojaat</span></button>
            <div><MessageCircle size={18} aria-hidden="true" /><b>{waiting}</b><span>do‘konlar javob bermagan yozishma</span></div>
          </div>
          <AdminTabs label="Davr" value={period} onChange={setPeriod} tabs={STATS_PERIODS.map((id) => ({ id, label: STATS_PERIOD_LABELS[id] }))} />
          <div className="admin-report" aria-busy={data.period !== period}>
            <div className="admin-tiles is-three">
              <div><span>Buyurtmalar</span><b>{formatNumber(data.totals.orders)}</b>{data.previous && <AdminDelta value={data.totals.orders} before={data.previous.orders} />}</div>
              <div><span>Sotilgan kitoblar</span><b>{formatNumber(data.totals.sold)}</b>{data.previous && <AdminDelta value={data.totals.sold} before={data.previous.sold} />}</div>
              <div><span>Tushum</span><b>{formatPrice(data.totals.revenue)}</b>{data.previous && <AdminDelta value={data.totals.revenue} before={data.previous.revenue} />}</div>
            </div>
            <section className="admin-block">
              <h3>Do‘konlar nazorati <small>bosing — to‘liq statistikasi</small></h3>
              <ul className="admin-shoplist">
                {data.shops.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => { setShop(s); window.scrollTo({ top: 0 }); }}>
                      <ShopMark shop={s} size={38} />
                      <span>
                        <strong>{s.name}</strong>
                        <small>{s.books} kitob · {s.orders} buyurtma · {s.sold} nusxa sotilgan</small>
                        {(s.status !== "active" || s.waiting > 0 || s.appeals > 0) && (
                          <small className="is-warn">{[s.status !== "active" && SHOP_STATUS_LABELS[s.status], s.waiting > 0 && `${s.waiting} ta javobsiz`, s.appeals > 0 && `${s.appeals} ta shikoyat yoki murojaat`].filter(Boolean).join(" · ")}</small>
                        )}
                        <i aria-hidden="true"><u style={{ width: `${(s.revenue / max) * 100}%` }} /></i>
                      </span>
                      <b>{formatPrice(s.revenue)}</b>
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
