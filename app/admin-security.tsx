"use client";

/** Xavfsizlik: aniqlangan hujum belgilari va xabar kanallari. */
import { useState } from "react";
import { BellRing, Check, CheckCheck, CircleAlert, CircleCheck, RefreshCw } from "lucide-react";
import { resolveSecurity, sendSecurityTest } from "@/lib/api/roles-client";
import { SECURITY_KIND_LABELS, SECURITY_SEVERITY_LABELS, type SecurityOverview } from "@/shared/contract";
import { AdminTabs, adminTime, errorText } from "./admin-kit";

type Tab = "open" | "resolved";

export default function AdminSecurity({ data, error: loadError, onChange, onReload }: {
  data: SecurityOverview | null;
  error?: string;
  onChange: (data: SecurityOverview) => void;
  onReload: () => void;
}) {
  const [tab, setTab] = useState<Tab>("open");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const resolve = (id?: number) => void run(async () => onChange(await resolveSecurity(id)));

  if (!data) return loadError ? <p className="admin-error" role="alert">{loadError}</p> : <p className="admin-empty">Yuklanmoqda…</p>;
  const ready = data.channels.telegram || data.channels.email;
  const list = data.events.filter((event) => (tab === "open") === !event.resolvedAt);
  return (
    <>
      <div className={`admin-alerts${ready ? "" : " is-off"}`}>
        {ready ? <CircleCheck size={20} aria-hidden="true" /> : <CircleAlert size={20} aria-hidden="true" />}
        <div>
          <strong>{ready ? "Avtomatik xabar yoqilgan" : "Avtomatik xabar yetib bormaydi"}</strong>
          <p>
            {ready
              ? `Xavfli hodisa aniqlansa, adminlarga darhol xabar boradi: ${[data.channels.telegram && "Telegram", data.channels.email && "email"].filter(Boolean).join(" va ")}.`
              : "Admin hisobiga Telegram ulang va botga /start bosing. Serverda bot tokeni (TELEGRAM_BOT_TOKEN) yoki email (RESEND_API_KEY, MAIL_FROM) sozlangan bo‘lishi kerak."}
          </p>
          <button type="button" className="admin-btn" disabled={busy} onClick={() => void run(async () => { await sendSecurityTest(); setNotice("Sinov xabari yuborildi."); })}><BellRing size={14} aria-hidden="true" />Sinov xabari</button>
        </div>
      </div>
      <div className="admin-row">
        <AdminTabs label="Hodisalar holati" value={tab} onChange={setTab} tabs={[{ id: "open", label: "Yangi", count: data.open }, { id: "resolved", label: "Ko‘rib chiqilgan" }]} />
        <button type="button" className="admin-btn is-icon" onClick={onReload} aria-label="Yangilash" title="Yangilash"><RefreshCw size={16} /></button>
      </div>
      <p className="admin-hint">«O‘rta» darajadagi hodisalar faqat shu yerda ko‘rinadi; «Yuqori» va «Juda xavfli» bo‘lsa, xabar ham yuboriladi.</p>
      {(error || loadError) && <p className="admin-error" role="alert">{error || loadError}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {!list.length && <p className="admin-empty">{tab === "open" ? "Yangi hodisa yo‘q — hujum belgilari aniqlanmadi." : "Hali ko‘rib chiqilgan hodisa yo‘q."}</p>}
      {tab === "open" && list.length > 1 && <button type="button" className="admin-btn admin-all" disabled={busy} onClick={() => resolve()}><CheckCheck size={14} aria-hidden="true" />Hammasi ko‘rib chiqildi</button>}
      <ul className="admin-events">
        {list.map((event) => (
          <li key={event.id}>
            <div>
              <span className={`admin-level is-${event.severity}`}>{SECURITY_SEVERITY_LABELS[event.severity]}</span>
              <strong>{SECURITY_KIND_LABELS[event.kind] ?? event.kind}</strong>
            </div>
            <code>{event.detail}</code>
            <p className="admin-meta">
              {event.ip === "*" ? "" : `IP: ${event.ip} · `}{event.hits} marta · {adminTime(event.firstAt)}{event.lastAt.slice(0, 16) === event.firstAt.slice(0, 16) ? "" : ` – ${adminTime(event.lastAt)}`}{event.alertedAt ? " · xabar yuborildi" : ""}
            </p>
            {!event.resolvedAt && <button type="button" className="admin-btn" disabled={busy} onClick={() => resolve(event.id)}><Check size={14} aria-hidden="true" />Ko‘rib chiqildi</button>}
          </li>
        ))}
      </ul>
    </>
  );
}
