"use client";

/** Boshqaruv statistikasi uchun umumiy qismlar: ustunli grafik (jadvali bilan), oldingi davrga nisbat, sonlar. */
import { useState } from "react";
import { MONTHS_UZ } from "@/lib/format-time";

/** 1234567 → «1 234 567». */
export const formatNumber = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** «2026-10-14» → «14-okt»; oy kaliti «2026-10» → «okt 2026». */
export const dayLabel = (key: string) => {
  const month = MONTHS_UZ[Number(key.slice(5, 7)) - 1];
  return key.length === 7 ? `${month} ${key.slice(0, 4)}` : `${Number(key.slice(8))}-${month}`;
};

/** Oldingi shunday davrga nisbatan o'zgarish. */
export function AdminDelta({ value, before }: { value: number; before: number }) {
  if (!before) return <em>{value ? "oldingi davrda 0" : "–"}</em>;
  const percent = Math.round(((value - before) / before) * 100);
  return <em className={percent > 0 ? "is-up" : percent < 0 ? "is-down" : ""}>{percent > 0 ? `▲ ${percent}%` : percent < 0 ? `▼ ${-percent}%` : "o‘zgarmagan"} <span>(oldin {formatNumber(before)})</span></em>;
}

/** O'qdagi yaxlit yuqori chegara: 1, 2, 5 × 10ⁿ, juft bo'linadigan. */
function niceMax(value: number): number {
  if (value <= 2) return 2;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 6, 8, 10].find((n) => n * power >= value) ?? 10;
  return step * power;
}

/** `tip` — kursor ostidagi qatorlar (birinchisi asosiy), `cells` — jadval ustunlari (`columns` tartibida). */
export type AdminChartPoint = { label: string; value: number; tip: string[]; cells: string[] };

export function AdminChart({ title, keyLabel, columns, points }: { title: string; keyLabel: string; columns: string[]; points: AdminChartPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...points.map((p) => p.value)));
  const last = points.length - 1;
  const point = active === null ? null : points[active] ?? null;
  const ticks = [...new Set([0, Math.round(last / 3), Math.round((last * 2) / 3), last])];
  const move = (step: number) => setActive((i) => Math.min(last, Math.max(0, (i ?? (step > 0 ? -1 : last + 1)) + step)));
  return (
    <section className="admin-block">
      <h3>{title} <small>Koreya vaqti</small></h3>
      <div className="admin-chart">
        <div className="admin-chart-axis" aria-hidden="true"><span>{formatNumber(max)}</span><span>{formatNumber(max / 2)}</span><span>0</span></div>
        <div
          className="admin-chart-plot"
          role="group"
          tabIndex={0}
          aria-label={`${title}: chap va o‘ng tugmalar bilan ko‘ring, to‘liq sonlar pastdagi jadvalda`}
          onMouseLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            move(e.key === "ArrowRight" ? 1 : -1);
          }}
        >
          {points.map((p, i) => (
            <span key={p.label} className={active === i ? "on" : ""} onMouseEnter={() => setActive(i)} onClick={() => setActive(i)}>
              <i style={{ height: `${(p.value / max) * 100}%` }} />
            </span>
          ))}
          {point && active !== null && (
            <div className="admin-tip" role="status" style={{ left: `clamp(70px, ${((active + 0.5) / points.length) * 100}%, calc(100% - 70px))` }}>
              {point.tip.map((line, i) => (i ? <span key={line}>{line}</span> : <b key={line}>{line}</b>))}
              <span>{point.label}</span>
            </div>
          )}
        </div>
        <div className="admin-chart-ticks" aria-hidden="true">{ticks.map((i) => <span key={i} style={{ left: `${((i + 0.5) / points.length) * 100}%` }}>{points[i].label}</span>)}</div>
      </div>
      <details className="admin-table">
        <summary>Jadval ko‘rinishi</summary>
        <div>
          <table>
            <thead><tr><th scope="col">{keyLabel}</th>{columns.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>{[...points].reverse().map((p) => <tr key={p.label}><th scope="row">{p.label}</th>{p.cells.map((cell, i) => <td key={columns[i]}>{cell}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
