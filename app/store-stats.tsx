"use client";

/**
 * Do'kon statistikasi: savdo grafigi va har kitob bo'yicha sotilgan, qolgan, so'ralgan, saqlangan.
 * Do'kon panelida (joriy do'kon) va «Admin boshqaruvi»da (`shopId` — istalgan do'kon) ishlatiladi.
 */
import { useEffect, useMemo, useState } from "react";
import { fetchShopStats } from "@/lib/api/store-client";
import { formatPrice, STATS_PERIOD_LABELS, STATS_PERIODS, type ShopBookStat, type ShopStats, type StatsPeriod } from "@/shared/contract";
import { AdminChart, AdminDelta, dayLabel, formatNumber } from "./admin-chart";
import { AdminTabs, errorText } from "./admin-kit";
import { BookCover } from "./store-ui";

type Sort = "sold" | "askers" | "wishes" | "stock" | "idle";
const SORTS: { id: Sort; label: string; empty: string; pick: (b: ShopBookStat) => boolean; order: (a: ShopBookStat, b: ShopBookStat) => number }[] = [
  { id: "sold", label: "Ko‘p sotilgan", empty: "Bu davrda sotuv yo‘q.", pick: (b) => b.sold > 0, order: (a, b) => b.sold - a.sold || b.revenue - a.revenue },
  { id: "askers", label: "Ko‘p so‘ralgan", empty: "Bu davrda kitoblar haqida savol kelmagan.", pick: (b) => b.askers > 0, order: (a, b) => b.askers - a.askers || b.questions - a.questions },
  { id: "wishes", label: "Ko‘p saqlangan", empty: "Hali hech kim kitobni javoniga saqlamagan.", pick: (b) => b.wishes > 0, order: (a, b) => b.wishes - a.wishes },
  { id: "stock", label: "Kam qolgan", empty: "Hamma kitob yetarli.", pick: (b) => !b.removed && b.price > 0 && b.stock !== null && b.stock <= 5, order: (a, b) => (a.stock ?? 0) - (b.stock ?? 0) || b.sold - a.sold },
  { id: "idle", label: "Sotilmagan", empty: "Bu davrda hamma kitobdan sotilgan.", pick: (b) => !b.removed && b.price > 0 && b.sold === 0, order: (a, b) => b.askers - a.askers || b.wishes - a.wishes || a.title.localeCompare(b.title) },
];
const PAGE = 20;

export default function StoreStats({ shopId }: { shopId?: string }) {
  const [period, setPeriod] = useState<StatsPeriod>("month");
  const [stats, setStats] = useState<ShopStats | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    fetchShopStats(period, shopId)
      .then((data) => { if (alive) { setStats(data); setError(""); } })
      .catch((e: unknown) => { if (alive) setError(errorText(e)); });
    return () => { alive = false; };
  }, [period, shopId]);

  return (
    <div className="admin-panel">
      <AdminTabs label="Davr" value={period} onChange={setPeriod} tabs={STATS_PERIODS.map((id) => ({ id, label: STATS_PERIOD_LABELS[id] }))} />
      {error && <p className="admin-error" role="alert">{error}</p>}
      {!stats && !error && <p className="admin-empty">Yuklanmoqda…</p>}
      {stats && <Report stats={stats} stale={stats.period !== period} />}
    </div>
  );
}

function Report({ stats, stale }: { stats: ShopStats; stale: boolean }) {
  const { totals, previous, catalog } = stats;
  const daily = stats.series[0].key.length === 10;
  const delta = (key: "sold" | "orders" | "revenue") => (previous ? <AdminDelta value={totals[key]} before={previous[key]} /> : null);
  return (
    <div className="admin-report" aria-busy={stale}>
      <div className="admin-tiles">
        <div><span>Sotilgan kitoblar</span><b>{formatNumber(totals.sold)}</b>{delta("sold")}<small>nusxa</small></div>
        <div><span>Buyurtmalar</span><b>{formatNumber(totals.orders)}</b>{delta("orders")}<small>{formatNumber(totals.buyers)} xaridordan</small></div>
        <div><span>Tushum</span><b>{formatPrice(totals.revenue)}</b>{delta("revenue")}<small>yetkazish bilan</small></div>
        <div><span>Omborda qolgan</span><b>{formatNumber(catalog.copies)}</b><small>{catalog.listed} xil kitob sotuvda{catalog.soldOut ? ` · ${catalog.soldOut} tasi tugagan` : ""}{catalog.hidden ? ` · ${catalog.hidden} tasi narxsiz, ko‘rinmaydi` : ""}</small></div>
      </div>
      <AdminChart
        title={daily ? "Sotilgan kitoblar kunlar bo‘yicha" : "Sotilgan kitoblar oylar bo‘yicha"}
        keyLabel={daily ? "Kun" : "Oy"}
        columns={["Nusxa", "Buyurtma", "Tushum"]}
        points={stats.series.map((p) => ({
          label: dayLabel(p.key), value: p.sold,
          tip: [`${formatNumber(p.sold)} ta kitob`, `${formatNumber(p.orders)} buyurtma`, formatPrice(p.revenue)],
          cells: [formatNumber(p.sold), formatNumber(p.orders), formatPrice(p.revenue)],
        }))}
      />
      <Books books={stats.books} />
    </div>
  );
}

function Books({ books }: { books: ShopBookStat[] }) {
  const [sort, setSort] = useState<Sort>("sold");
  const [more, setMore] = useState(false);
  const current = SORTS.find((s) => s.id === sort)!;
  const list = useMemo(() => books.filter(current.pick).sort(current.order), [books, current]);
  const shown = more ? list : list.slice(0, PAGE);
  return (
    <section className="admin-block">
      <h3>Kitoblar bo‘yicha</h3>
      <AdminTabs label="Kitoblarni saralash" value={sort} onChange={(id) => { setSort(id); setMore(false); }} tabs={SORTS.map(({ id, label }) => ({ id, label }))} />
      {!list.length ? <p className="admin-empty">{current.empty}</p> : (
        <ul className="admin-books">
          {shown.map((b) => (
            <li key={b.bookId}>
              <BookCover book={b} size="sm" />
              <div>
                <strong>{b.title}</strong>
                <small>{b.removed ? "Do‘kondan o‘chirilgan" : `${b.author}${b.price > 0 ? ` · ${formatPrice(b.price)}` : " · narxsiz"}`}</small>
              </div>
              <dl>
                <div className={sort === "sold" || sort === "idle" ? "is-key" : ""}><dt>Sotilgan</dt><dd>{formatNumber(b.sold)}{b.revenue > 0 && <small>{formatPrice(b.revenue)}</small>}</dd></div>
                <div className={`${sort === "stock" ? "is-key" : ""}${b.stock === 0 ? " is-out" : ""}`}><dt>Qolgan</dt><dd>{b.removed ? "–" : b.stock === null ? <small>sanalmaydi</small> : b.stock === 0 ? "Tugagan" : formatNumber(b.stock)}</dd></div>
                <div className={sort === "askers" ? "is-key" : ""}><dt>So‘ragan</dt><dd>{formatNumber(b.askers)}{b.questions > b.askers && <small>{b.questions} savol</small>}</dd></div>
                <div className={sort === "wishes" ? "is-key" : ""}><dt>Saqlagan</dt><dd>{formatNumber(b.wishes)}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      )}
      {list.length > shown.length && <button type="button" className="admin-btn admin-all" onClick={() => setMore(true)}>Yana {list.length - shown.length} ta kitob</button>}
      <p className="admin-hint admin-books-note">«So‘ragan» — shu davrda kitob sahifasidan savol yozgan xaridorlar soni. «Saqlagan» — hozir javonida turganlar.</p>
    </section>
  );
}
