"use client";

/** Tashriflar statistikasi: kimlar, qachon, qayerdan kirdi va qaysi bo'limlarni ochdi. */
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { fetchVisitStats } from "@/lib/api/roles-client";
import { VISIT_PERIODS, VISIT_PERIOD_LABELS, VISIT_SECTION_LABELS, type VisitPeriod, type VisitSection, type VisitShare, type VisitStats } from "@/shared/contract";
import { AdminChart, AdminDelta, dayLabel, formatNumber } from "./admin-chart";
import { AdminTabs, adminTime } from "./admin-kit";

const DEVICE_LABELS: Record<string, string> = { mobile: "Telefon", tablet: "Planshet", desktop: "Kompyuter" };
const sectionLabel = (key: string) => VISIT_SECTION_LABELS[key as VisitSection] ?? key;
const sourceLabel = (key: string) => key || "To‘g‘ridan-to‘g‘ri";
/** «09» → «09:00», «2026-10-14» → «14-okt». */
const pointLabel = (key: string) => (key.length === 2 ? `${key}:00` : dayLabel(key));

export default function AdminVisits() {
  const [period, setPeriod] = useState<VisitPeriod>("week");
  const [nonce, setNonce] = useState(0);
  const [stats, setStats] = useState<VisitStats | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetchVisitStats(period)
      .then((data) => { if (alive) { setStats(data); setError(""); } })
      .catch((e: Error) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [period, nonce]);

  return (
    <>
      <div className="admin-row">
        <AdminTabs label="Davr" value={period} onChange={setPeriod} tabs={VISIT_PERIODS.map((id) => ({ id, label: VISIT_PERIOD_LABELS[id] }))} />
        <button type="button" className="admin-btn is-icon" onClick={() => setNonce((n) => n + 1)} aria-label="Yangilash" title="Yangilash"><RefreshCw size={16} /></button>
      </div>
      <p className="admin-hint">Har bir kirish sanaladi: 30 daqiqadan uzoq tanaffusdan keyin o‘sha qurilma ham yangi tashrif. Botlar hisobga olinmaydi, IP manzil saqlanmaydi.</p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {!stats && !error && <p className="admin-empty">Yuklanmoqda…</p>}
      {stats && <Report stats={stats} stale={stats.period !== period} />}
    </>
  );
}

function Report({ stats, stale }: { stats: VisitStats; stale: boolean }) {
  const { totals, previous } = stats;
  const tiles = [
    { label: "Tashriflar", value: totals.visits, before: previous.visits, note: "saytga kirishlar soni" },
    { label: "Qurilmalar", value: totals.visitors, before: previous.visitors, note: "takrorlanmas" },
    { label: "Yangi", value: totals.newVisitors, before: previous.newVisitors, note: "birinchi marta kelgan" },
    { label: "Ochilgan bo‘limlar", value: totals.views, before: previous.views, note: totals.visits ? `har tashrifda ~${(totals.views / totals.visits).toFixed(1)}` : "" },
  ];
  return (
    <div className="admin-report" aria-busy={stale}>
      <p className="admin-now"><i aria-hidden="true" />Oxirgi 30 daqiqada faol: <b>{formatNumber(stats.activeNow)}</b> qurilma</p>
      <div className="admin-tiles">
        {tiles.map((tile) => (
          <div key={tile.label}>
            <span>{tile.label}</span>
            <b>{formatNumber(tile.value)}</b>
            <AdminDelta value={tile.value} before={tile.before} />
            <small>{tile.note}</small>
          </div>
        ))}
      </div>
      <AdminChart
        title={stats.period === "today" ? "Tashriflar soatlar bo‘yicha" : "Tashriflar kunlar bo‘yicha"}
        keyLabel={stats.period === "today" ? "Soat" : "Kun"}
        columns={["Tashrif", "Qurilma"]}
        points={stats.series.map((p) => ({ label: pointLabel(p.key), value: p.visits, tip: [`${formatNumber(p.visits)} tashrif`, `${formatNumber(p.visitors)} qurilma`], cells: [formatNumber(p.visits), formatNumber(p.visitors)] }))}
      />
      <div className="admin-shares">
        <Shares title="Eng ko‘p ochilgan bo‘limlar" items={stats.sections} label={sectionLabel} />
        <Shares title="Qayerdan kelishgan" items={stats.sources} label={sourceLabel} />
        <Shares title="Qurilma turi" items={stats.devices} label={(key) => DEVICE_LABELS[key] ?? key} />
        <Shares title="Brauzer" items={stats.browsers} label={(key) => key} />
        <Shares title="Tizim" items={stats.systems} label={(key) => key} />
        <Shares title="Kim" items={totals.visits ? [{ key: "Ro‘yxatdan o‘tgan", count: totals.signedIn }, { key: "Mehmon", count: totals.visits - totals.signedIn }] : []} label={(key) => key} />
      </div>
      <section className="admin-block">
        <h3>Oxirgi tashriflar</h3>
        {!stats.recent.length ? <p className="admin-empty">Hali tashrif yo‘q. Hisob shu versiya serverga o‘rnatilgan paytdan boshlanadi.</p> : (
          <ul className="admin-recent">
            {stats.recent.map((visit) => (
              <li key={visit.id}>
                <span><strong>{visit.name ?? "Mehmon"}</strong><small>{DEVICE_LABELS[visit.device] ?? visit.device} · {visit.os} · {visit.browser} · {sourceLabel(visit.source)}</small></span>
                <span><small>{adminTime(visit.startedAt)}</small><small>{visit.views} ta bo‘lim</small></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Shares({ title, items, label }: { title: string; items: VisitShare[]; label: (key: string) => string }) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <section className="admin-block">
      <h3>{title}</h3>
      {!total ? <p className="admin-empty">Ma’lumot yo‘q</p> : (
        <ul className="admin-bars">
          {items.map((item) => (
            <li key={item.key}>
              <span>{label(item.key)}</span>
              <b>{formatNumber(item.count)} <small>{Math.round((item.count / total) * 100)}%</small></b>
              <i aria-hidden="true"><u style={{ width: `${(item.count / max) * 100}%` }} /></i>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
