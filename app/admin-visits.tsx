"use client";

/** Tashriflar statistikasi: kimlar, qachon, qayerdan kirdi va qaysi bo'limlarni ochdi. */
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { fetchVisitStats } from "@/lib/api/roles-client";
import { MONTHS_UZ } from "@/lib/format-time";
import { VISIT_PERIODS, VISIT_PERIOD_LABELS, VISIT_SECTION_LABELS, type VisitPeriod, type VisitSection, type VisitShare, type VisitStats } from "@/shared/contract";
import { AdminTabs, adminTime } from "./admin-kit";

const DEVICE_LABELS: Record<string, string> = { mobile: "Telefon", tablet: "Planshet", desktop: "Kompyuter" };
const number = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const sectionLabel = (key: string) => VISIT_SECTION_LABELS[key as VisitSection] ?? key;
const sourceLabel = (key: string) => key || "To‘g‘ridan-to‘g‘ri";
/** «09» → «09:00», «2026-10-14» → «14-okt». */
const pointLabel = (key: string) => (key.length === 2 ? `${key}:00` : `${Number(key.slice(8))}-${MONTHS_UZ[Number(key.slice(5, 7)) - 1]}`);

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
      <p className="admin-now"><i aria-hidden="true" />Oxirgi 30 daqiqada faol: <b>{number(stats.activeNow)}</b> qurilma</p>
      <div className="admin-tiles">
        {tiles.map((tile) => (
          <div key={tile.label}>
            <span>{tile.label}</span>
            <b>{number(tile.value)}</b>
            <Delta value={tile.value} before={tile.before} />
            <small>{tile.note}</small>
          </div>
        ))}
      </div>
      <VisitsChart stats={stats} />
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

/** Oldingi shunday davrga nisbatan o'zgarish. */
function Delta({ value, before }: { value: number; before: number }) {
  if (!before) return <em>{value ? "oldingi davrda 0" : "–"}</em>;
  const percent = Math.round(((value - before) / before) * 100);
  return <em className={percent > 0 ? "is-up" : percent < 0 ? "is-down" : ""}>{percent > 0 ? `▲ ${percent}%` : percent < 0 ? `▼ ${-percent}%` : "o‘zgarmagan"} <span>(oldin {number(before)})</span></em>;
}

/** O'qdagi yaxlit yuqori chegara: 1, 2, 5 × 10ⁿ, juft bo'linadigan. */
function niceMax(value: number): number {
  if (value <= 2) return 2;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 6, 8, 10].find((n) => n * power >= value) ?? 10;
  return step * power;
}

function VisitsChart({ stats }: { stats: VisitStats }) {
  const [active, setActive] = useState<number | null>(null);
  const { series } = stats;
  const max = niceMax(Math.max(...series.map((p) => p.visits)));
  const point = active === null ? null : series[active];
  const last = series.length - 1;
  const ticks = [0, Math.round(last / 3), Math.round((last * 2) / 3), last];
  const move = (step: number) => setActive((i) => Math.min(last, Math.max(0, (i ?? (step > 0 ? -1 : last + 1)) + step)));
  return (
    <section className="admin-block">
      <h3>{stats.period === "today" ? "Tashriflar soatlar bo‘yicha" : "Tashriflar kunlar bo‘yicha"} <small>Koreya vaqti</small></h3>
      <div className="admin-chart">
        <div className="admin-chart-axis" aria-hidden="true"><span>{number(max)}</span><span>{number(max / 2)}</span><span>0</span></div>
        <div
          className="admin-chart-plot"
          role="group"
          tabIndex={0}
          aria-label="Tashriflar grafigi: chap va o‘ng tugmalar bilan ko‘ring, to‘liq sonlar pastdagi jadvalda"
          onMouseLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            move(e.key === "ArrowRight" ? 1 : -1);
          }}
        >
          {series.map((p, i) => (
            <span key={p.key} className={active === i ? "on" : ""} onMouseEnter={() => setActive(i)} onClick={() => setActive(i)}>
              <i style={{ height: `${(p.visits / max) * 100}%` }} />
            </span>
          ))}
          {point && active !== null && (
            <div className="admin-tip" role="status" style={{ left: `clamp(70px, ${((active + 0.5) / series.length) * 100}%, calc(100% - 70px))` }}>
              <b>{number(point.visits)} tashrif</b>
              <span>{number(point.visitors)} qurilma</span>
              <span>{pointLabel(point.key)}</span>
            </div>
          )}
        </div>
        <div className="admin-chart-ticks" aria-hidden="true">{ticks.map((i) => <span key={i} style={{ left: `${((i + 0.5) / series.length) * 100}%` }}>{pointLabel(series[i].key)}</span>)}</div>
      </div>
      <details className="admin-table">
        <summary>Jadval ko‘rinishi</summary>
        <div>
          <table>
            <thead><tr><th scope="col">{stats.period === "today" ? "Soat" : "Kun"}</th><th scope="col">Tashrif</th><th scope="col">Qurilma</th></tr></thead>
            <tbody>{[...series].reverse().map((p) => <tr key={p.key}><th scope="row">{pointLabel(p.key)}</th><td>{number(p.visits)}</td><td>{number(p.visitors)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </section>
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
              <b>{number(item.count)} <small>{Math.round((item.count / total) * 100)}%</small></b>
              <i aria-hidden="true"><u style={{ width: `${(item.count / max) * 100}%` }} /></i>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
