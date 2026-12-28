"use client";

/** Foydalanuvchi: Bir Ilm sayti yoki do'kon haqida shikoyat va murojaat yuborish; yuborganlari va javoblari. */
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { fetchMyAppeals, sendAppeal } from "@/lib/api/admin-center-client";
import { APPEAL_KIND_LABELS, APPEAL_KINDS, APPEAL_LIMITS, type Appeal, type AppealKind } from "@/shared/contract";
import { AdminTabs, adminTime, errorText } from "./admin-kit";

/** `shop` berilsa — do'kon haqida, aks holda Bir Ilm sayti haqida. */
export function AppealForm({ shop, onSent, onCancel }: { shop?: { id: string; name: string }; onSent: (items: Appeal[]) => void; onCancel?: () => void }) {
  const [kind, setKind] = useState<AppealKind>(shop ? "complaint" : "request");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const items = await sendAppeal({ scope: shop ? "shop" : "site", shopId: shop?.id ?? null, kind, body });
      setBody("");
      toast.success("Yuborildi. Javob bildirishnomalarda chiqadi.");
      onSent(items);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-panel appeal-form" onSubmit={(e) => void submit(e)}>
      <AdminTabs label="Turi" value={kind} onChange={setKind} tabs={APPEAL_KINDS.map((id) => ({ id, label: APPEAL_KIND_LABELS[id] }))} />
      <label htmlFor="appeal-body">{shop ? `«${shop.name}» do‘koni haqida nima demoqchisiz?` : "Bir Ilm haqida nima demoqchisiz?"}</label>
      <textarea id="appeal-body" rows={5} required minLength={10} maxLength={APPEAL_LIMITS.body} value={body} onChange={(e) => setBody(e.target.value)} placeholder={kind === "complaint" ? "Nima bo‘lganini yozing: qachon, qaysi buyurtma yoki sahifa" : "Taklif, savol yoki iltimosingiz"} />
      <p className="admin-hint">{shop ? "Xabaringizni do‘kon emas, Bir Ilm admini ko‘radi." : "Xabaringizni Bir Ilm admini o‘qiydi."}</p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div>
        {onCancel && <button type="button" className="admin-btn" disabled={busy} onClick={onCancel}>Bekor qilish</button>}
        <button type="submit" className="admin-btn is-primary" disabled={busy}>{busy ? "Yuborilmoqda…" : "Yuborish"}</button>
      </div>
    </form>
  );
}

/** Profil → Yordam → «Murojaat va shikoyat». */
export default function AppealsScreen() {
  const [items, setItems] = useState<Appeal[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    fetchMyAppeals().then((list) => { if (alive) setItems(list); }).catch((e: unknown) => { if (alive) setError(errorText(e)); });
    return () => { alive = false; };
  }, []);
  return (
    <>
      <AppealForm onSent={setItems} />
      <div className="admin-panel">
        {error && <p className="admin-error" role="alert">{error}</p>}
        {items && items.length > 0 && (
          <>
            <h2 className="appeal-title">Yuborganlarim</h2>
            <ul className="admin-appeals">
              {items.map((appeal) => (
                <li key={appeal.id}>
                  <header>
                    <span className={`admin-level${appeal.kind === "complaint" ? " is-high" : ""}`}>{APPEAL_KIND_LABELS[appeal.kind]}</span>
                    <strong>{appeal.shopName ?? "Bir Ilm"}</strong>
                    <time>{adminTime(appeal.createdAt)}</time>
                  </header>
                  <p>{appeal.body}</p>
                  {appeal.reply
                    ? <blockquote><small>Bir Ilm javobi</small>{appeal.reply}</blockquote>
                    : <small className="admin-meta">{appeal.status === "new" ? "Ko‘rib chiqilmoqda" : "Ko‘rib chiqildi"}</small>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
