"use client";

/**
 * Do'kon sozlamalari (xodimlar): to'lov rekvizitlari, yetkazish, ish vaqti va avtojavob, tezkor javoblar, xodimlar.
 * Bularning hammasi faqat do'konga tegishli — Bir Ilm sozlamalaridan alohida saqlanadi.
 * Operator ko'radi, menejer va egasi o'zgartiradi; xodimlarni faqat egasi boshqaradi.
 */
import { FormEvent, useEffect, useState } from "react";
import { Pencil, Plus, Search, Trash2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import {
  addQuickReply,
  deleteQuickReply,
  fetchQuickReplies,
  fetchStaff,
  fetchStoreSettings,
  findStaffCandidates,
  removeStaff,
  saveStoreSettings,
  setStaff,
  updateQuickReply,
} from "@/lib/api/store-client";
import {
  STORE_LIMITS,
  STORE_ROLE_LABELS,
  STORE_ROLES,
  type QuickReply,
  type StoreMe,
  type StoreRole,
  type StoreSettings,
  type StoreStaffCandidate,
  type StoreStaffMember,
} from "@/shared/contract";
import BannerSettings from "./store-banners";
import { Card, initialOf, Label, Loading, SwitchRow, TopBar } from "./store-kit";

export default function AdminSettings({ me, myId, onBack }: { me: StoreMe; myId: string; onBack: () => void }) {
  return (
    <>
      <TopBar onBack={onBack} title="Do‘kon sozlamalari" sub="Faqat do‘konga tegishli" />
      {me.can.settings && <BannerSettings />}
      <SettingsForm canEdit={me.can.settings} />
      <QuickReplies canEdit={me.can.settings} />
      {me.can.staff && <Staff myId={myId} />}
    </>
  );
}

type Text = Exclude<keyof StoreSettings, "deliveryFee" | "freeDeliveryFrom" | "pickupEnabled" | "autoReply">;

function SettingsForm({ canEdit }: { canEdit: boolean }) {
  const [form, setForm] = useState<StoreSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetchStoreSettings().then((s) => { if (alive) setForm(s); }).catch((e: Error) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, []);

  if (!form) return error ? <p className="sd-error" role="alert">{error}</p> : <Loading />;

  const text = (key: Text) => (e: { target: { value: string } }) => setForm((f) => (f ? { ...f, [key]: e.target.value } : f));
  const num = (key: "deliveryFee" | "freeDeliveryFrom") => (e: { target: { value: string } }) =>
    setForm((f) => (f ? { ...f, [key]: Number(e.target.value.replace(/\D/g, "").slice(0, 8) || 0) } : f));
  const flag = (key: "pickupEnabled" | "autoReply") => (v: boolean) => setForm((f) => (f ? { ...f, [key]: v } : f));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setError("");
    try {
      setForm(await saveStoreSettings(form));
      toast.success("Do‘kon sozlamalari saqlandi");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }

  const off = !canEdit || busy;
  const input = (id: Text, label: string, props: { placeholder?: string; max?: number; type?: string } = {}) => (
    <div className="sd-field">
      <label htmlFor={`st-${id}`}>{label}</label>
      <input id={`st-${id}`} type={props.type ?? "text"} value={form[id]} placeholder={props.placeholder} maxLength={props.max} onChange={text(id)} disabled={off} />
    </div>
  );

  return (
    <form onSubmit={(e) => void submit(e)} aria-label="Do‘kon sozlamalari">
      {!canEdit && <p className="sd-hint">Sozlamalarni do‘kon egasi yoki menejeri o‘zgartiradi — siz ko‘rib turasiz.</p>}
      <Label>To‘lov rekvizitlari</Label>
      <Card className="sd-pad">
        {input("bankName", "Bank", { placeholder: "Masalan: KB Kookmin", max: 80 })}
        {input("accountNumber", "Hisob raqami", { max: 64 })}
        {input("accountHolder", "Qabul qiluvchi", { max: 80 })}
        <div className="sd-field">
          <label htmlFor="st-paymentNote">Izoh (rekvizit kartasida)</label>
          <textarea id="st-paymentNote" rows={2} maxLength={300} value={form.paymentNote} onChange={text("paymentNote")} disabled={off} placeholder="Masalan: izohga buyurtma raqamini yozing" />
        </div>
      </Card>

      <Label>Yetkazish</Label>
      <Card className="sd-pad">
        <div className="sd-field-row">
          <div className="sd-field"><label htmlFor="st-fee">Yetkazish narxi (₩)</label><input id="st-fee" inputMode="numeric" value={form.deliveryFee || ""} placeholder="0" onChange={num("deliveryFee")} disabled={off} /></div>
          <div className="sd-field"><label htmlFor="st-free">Bepul yetkazish (₩ dan)</label><input id="st-free" inputMode="numeric" value={form.freeDeliveryFrom || ""} placeholder="0 — o‘chiq" onChange={num("freeDeliveryFrom")} disabled={off} /></div>
        </div>
        {input("deliveryDays", "Yetkazish muddati", { placeholder: "Masalan: 1–3 kun", max: 40 })}
      </Card>
      <Card>
        <SwitchRow title="O‘zi olib ketish" sub="Xaridor do‘kondan olib ketishi mumkin (yetkazish bepul)" checked={form.pickupEnabled} onChange={flag("pickupEnabled")} disabled={off} />
        {form.pickupEnabled && (
          <div className="sd-pad sd-field">
            <label htmlFor="st-pickup">Olib ketish manzili</label>
            <textarea id="st-pickup" rows={2} maxLength={STORE_LIMITS.address} value={form.pickupAddress} onChange={text("pickupAddress")} disabled={off} />
          </div>
        )}
      </Card>

      <Label>Ish vaqti (Seul vaqti)</Label>
      <Card className="sd-pad">
        <div className="sd-field-row">
          {input("workStart", "Boshlanishi", { type: "time" })}
          {input("workEnd", "Tugashi", { type: "time" })}
        </div>
      </Card>
      <Card>
        <SwitchRow title="Avtojavob" sub="Ish vaqtidan tashqari yozganlarga bir marta yuboriladi" checked={form.autoReply} onChange={flag("autoReply")} disabled={off} />
        {form.autoReply && (
          <div className="sd-pad sd-field">
            <label htmlFor="st-auto">Avtojavob matni</label>
            <textarea id="st-auto" rows={3} maxLength={500} value={form.autoReplyText} onChange={text("autoReplyText")} disabled={off} />
          </div>
        )}
      </Card>
      {error && <p className="sd-error" role="alert">{error}</p>}
      {canEdit && <button type="submit" className="sd-btn is-primary is-block sd-gap" disabled={busy}>{busy ? "Saqlanmoqda…" : "Sozlamalarni saqlash"}</button>}
    </form>
  );
}

function QuickReplies({ canEdit }: { canEdit: boolean }) {
  const [items, setItems] = useState<QuickReply[] | null>(null);
  const [draft, setDraft] = useState<{ id: number | null; title: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchQuickReplies().then((r) => { if (alive) setItems(r); }).catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, []);

  async function run(action: () => Promise<QuickReply[]>, success: string) {
    setBusy(true);
    try {
      setItems(await action());
      toast.success(success);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const input = { title: draft.title.trim(), body: draft.body.trim() };
    const ok = await run(() => (draft.id === null ? addQuickReply(input) : updateQuickReply(draft.id, input)), "Tezkor javob saqlandi");
    if (ok) setDraft(null);
  }

  return (
    <>
      <Label action={canEdit && !draft ? <button type="button" className="sd-link" onClick={() => setDraft({ id: null, title: "", body: "" })}><Plus size={14} />Qo‘shish</button> : undefined}>Tezkor javoblar</Label>
      <Card>
        {items === null ? <Loading /> : !items.length && !draft ? <p className="sd-note">Chatda bir bosishda yuboriladigan tayyor javoblar shu yerda turadi.</p> : items.map((q) => (
          <div key={q.id} className="sd-reply">
            <span className="sd-row-text"><strong>{q.title}</strong><small>{q.body}</small></span>
            {canEdit && <>
              <button type="button" className="sd-icon" disabled={busy} aria-label={`${q.title} ni tahrirlash`} onClick={() => setDraft({ id: q.id, title: q.title, body: q.body })}><Pencil size={16} /></button>
              <button type="button" className="sd-icon" disabled={busy} aria-label={`${q.title} ni o‘chirish`} onClick={() => window.confirm("O‘chirilsinmi?") && void run(() => deleteQuickReply(q.id), "O‘chirildi")}><Trash2 size={16} /></button>
            </>}
          </div>
        ))}
        {draft && (
          <form className="sd-pad" onSubmit={(e) => void save(e)}>
            <div className="sd-field"><label htmlFor="qr-title">Nomi</label><input id="qr-title" maxLength={40} value={draft.title} placeholder="Masalan: Yetkazish muddati" onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
            <div className="sd-field"><label htmlFor="qr-body">Matni</label><textarea id="qr-body" rows={3} maxLength={STORE_LIMITS.chatBody} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></div>
            <div className="sd-actions">
              <button type="button" className="sd-btn is-ghost" onClick={() => setDraft(null)}>Bekor</button>
              <button type="submit" className="sd-btn is-primary" disabled={busy || !draft.title.trim() || !draft.body.trim()}>Saqlash</button>
            </div>
          </form>
        )}
      </Card>
    </>
  );
}

function Staff({ myId }: { myId: string }) {
  const [items, setItems] = useState<StoreStaffMember[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<StoreStaffCandidate[]>([]);
  const [role, setRole] = useState<StoreRole>("operator");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchStaff().then((s) => { if (alive) setItems(s); }).catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, []);

  // Qidiruv: yozish to'xtagach so'raladi.
  useEffect(() => {
    const q = query.trim();
    if (!adding || q.length < 2) return;
    let alive = true;
    const timer = setTimeout(() => {
      findStaffCandidates(q).then((r) => { if (alive) setFound(r); }).catch(() => { if (alive) setFound([]); });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [query, adding]);

  async function run(action: () => Promise<StoreStaffMember[]>, success: string) {
    setBusy(true);
    try {
      setItems(await action());
      toast.success(success);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const owners = items?.filter((s) => s.role === "owner").length ?? 0;
  const closeAdd = () => { setAdding(false); setQuery(""); setFound([]); };

  return (
    <>
      <Label action={!adding ? <button type="button" className="sd-link" onClick={() => setAdding(true)}><UserPlus size={14} />Qo‘shish</button> : undefined}>Xodimlar</Label>
      <Card>
        {items === null ? <Loading /> : items.map((s) => {
          const lastOwner = s.role === "owner" && owners <= 1;
          return (
            <div key={s.userId} className="sd-staff">
              <span className="sd-inbox-icon is-person">{initialOf(s.name)}</span>
              <span className="sd-row-text"><strong>{s.name}{s.userId === myId ? " (siz)" : ""}</strong><small>{s.username ? `@${s.username}` : "—"}</small></span>
              <select aria-label={`${s.name} roli`} value={s.role} disabled={busy || lastOwner} onChange={(e) => void run(() => setStaff({ userId: s.userId, role: e.target.value as StoreRole }), "Rol o‘zgardi")}>
                {STORE_ROLES.map((r) => <option key={r} value={r}>{STORE_ROLE_LABELS[r]}</option>)}
              </select>
              <button type="button" className="sd-icon" disabled={busy || lastOwner} aria-label={`${s.name} ni xodimlardan olib tashlash`} title={lastOwner ? "Oxirgi egani olib bo‘lmaydi" : "Olib tashlash"} onClick={() => window.confirm(`${s.name} do‘kon xodimlaridan olib tashlansinmi?`) && void run(() => removeStaff(s.userId), "Olib tashlandi")}><Trash2 size={16} /></button>
            </div>
          );
        })}
        {adding && (
          <div className="sd-pad sd-staff-add">
            <div className="sd-searchrow">
              <label className="sd-search">
                <Search size={18} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ism yoki @tahallus" aria-label="Foydalanuvchini qidirish" autoFocus />
              </label>
              <button type="button" className="sd-icon" onClick={closeAdd} aria-label="Yopish"><X size={18} /></button>
            </div>
            <div className="sd-field">
              <label htmlFor="staff-role">Rol</label>
              <select id="staff-role" value={role} onChange={(e) => setRole(e.target.value as StoreRole)}>
                {STORE_ROLES.map((r) => <option key={r} value={r}>{STORE_ROLE_LABELS[r]}</option>)}
              </select>
            </div>
            {query.trim().length >= 2 && (
              <ul className="sd-candidates">
                {!found.length ? <li className="sd-note">Topilmadi.</li> : found.map((c) => (
                  <li key={c.userId}>
                    <span className="sd-row-text"><strong>{c.name}</strong><small>{c.username ? `@${c.username}` : ""}{c.role ? ` · ${STORE_ROLE_LABELS[c.role]}` : ""}</small></span>
                    <button type="button" className="sd-btn is-primary is-small" disabled={busy} onClick={() => void run(() => setStaff({ userId: c.userId, role }), `${c.name}: ${STORE_ROLE_LABELS[role]}`).then((ok) => ok && closeAdd())}>Qo‘shish</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>
      <p className="sd-foot">Egasi — hammasi; menejer — kitoblar, sozlamalar, buyurtma va chat; operator — buyurtma va chat.</p>
    </>
  );
}
