"use client";

/** Boshqaruv paneli bo'limlari uchun umumiy qismlar. */
import { useState } from "react";
import { parseServerTime } from "@/lib/format-time";

/** Panel bo'yicha barcha vaqtlar — Koreya vaqti (statistika kunlari bilan bir xil): «14.10.2026, 09:05». */
export function adminTime(value: string, withTime = true): string {
  const ms = parseServerTime(value);
  if (Number.isNaN(ms)) return "";
  const iso = new Date(ms + 9 * 60 * 60 * 1000).toISOString();
  const date = `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  return withTime ? `${date}, ${iso.slice(11, 16)}` : date;
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : "So‘rov bajarilmadi.");

export function AdminTabs<T extends string>({ label, tabs, value, onChange }: {
  label: string;
  tabs: readonly { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="admin-tabs" role="group" aria-label={label}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" aria-pressed={value === tab.id} className={value === tab.id ? "on" : ""} onClick={() => onChange(tab.id)}>
          {tab.label}{tab.count === undefined ? "" : ` · ${tab.count}`}
        </button>
      ))}
    </div>
  );
}

/** Bloklash yoki o'chirishdan oldin tasdiq; `reasonLabel` berilsa — sabab maydoni bilan. */
export function AdminConfirm({ text, action, reasonLabel, busy, onConfirm, onCancel }: {
  text: string;
  action: string;
  reasonLabel?: string;
  busy: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <form className="admin-confirm" onSubmit={(e) => { e.preventDefault(); onConfirm(reason.trim()); }}>
      <p>{text}</p>
      {reasonLabel && <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={reasonLabel} aria-label={reasonLabel} />}
      <div>
        <button type="button" className="admin-btn" disabled={busy} onClick={onCancel}>Bekor qilish</button>
        <button type="submit" className="admin-btn is-danger" disabled={busy}>{action}</button>
      </div>
    </form>
  );
}
