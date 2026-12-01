"use client";

import { FormEvent, useState } from "react";
import { Facebook, Instagram, Telegram, YouTube } from "./brand-icons";
import { toast } from "sonner";
import { notifySiteChanged, saveDonation, saveSiteLinks, useDonation, useSiteLinks } from "@/lib/api/site-client";
import { DONATION_LIMITS, SOCIAL_KEYS, SOCIAL_LABELS, formatCardNumber, type DonationSettings, type SiteLinks, type SocialKey } from "@/shared/contract";

const ICONS = { telegram: Telegram, youtube: YouTube, instagram: Instagram, facebook: Facebook } as const;
const HINTS: Record<SocialKey, string> = {
  telegram: "https://t.me/kanal_nomi yoki @kanal_nomi",
  youtube: "https://youtube.com/@kanal_nomi",
  instagram: "https://instagram.com/sahifa_nomi",
  facebook: "https://facebook.com/sahifa_nomi",
};

/** Admin: Bir Ilm'ning ijtimoiy tarmoq havolalari. Bo'sh qoldirilgan tarmoq ilovada ko'rinmaydi. */
export default function AdminSite() {
  const { value: links, loading } = useSiteLinks();
  const donation = useDonation();
  if (loading || donation.loading) return <p className="admin-empty">Yuklanmoqda…</p>;
  return <>
    <LinksForm initial={links} />
    <DonationForm initial={donation.value} />
  </>;
}

/** Admin: donat rekvizitlari. Bo'sh qoldirilgan usul ko'rinmaydi; hammasi bo'sh bo'lsa donat tugmasi yashirinadi. */
function DonationForm({ initial }: { initial: DonationSettings }) {
  const [form, setForm] = useState({
    cardNumber: initial.cardNumber ? formatCardNumber(initial.cardNumber) : "",
    cardHolder: initial.cardHolder ?? "",
    clickUrl: initial.clickUrl ?? "",
    paymeUrl: initial.paymeUrl ?? "",
    krBank: initial.krBank ?? "",
    krAccount: initial.krAccount ?? "",
    krHolder: initial.krHolder ?? "",
    note: initial.note ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await saveDonation(form);
      notifySiteChanged();
      toast.success("Donat sozlamalari saqlandi");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-panel admin-site admin-donation" onSubmit={(e) => void submit(e)}>
      <h3 className="admin-donation-title">Donat (loyihani qo‘llab-quvvatlash)</h3>
      <p className="admin-donation-hint">Faqat to‘ldirilgan usullar foydalanuvchiga ko‘rinadi. Hammasi bo‘sh bo‘lsa, donat tugmasi chiqmaydi.</p>
      <h4 className="admin-donation-group">O‘zbekiston</h4>
      <label className="device-field"><span>Karta raqami (Uzcard / Humo / Visa)</span>
        <input id="donation-card" value={form.cardNumber} onChange={(e) => set("cardNumber")(e.target.value)} placeholder="8600 0000 0000 0000" inputMode="numeric" autoComplete="off" maxLength={DONATION_LIMITS.card} /></label>
      <label className="device-field"><span>Karta egasi</span>
        <input id="donation-holder" value={form.cardHolder} onChange={(e) => set("cardHolder")(e.target.value)} placeholder="Ism Familiya" autoComplete="off" maxLength={DONATION_LIMITS.holder} /></label>
      <label className="device-field"><span>Click to‘lov havolasi</span>
        <input id="donation-click" value={form.clickUrl} onChange={(e) => set("clickUrl")(e.target.value)} placeholder="https://my.click.uz/…" inputMode="url" autoComplete="off" maxLength={DONATION_LIMITS.url} /></label>
      <label className="device-field"><span>Payme to‘lov havolasi</span>
        <input id="donation-payme" value={form.paymeUrl} onChange={(e) => set("paymeUrl")(e.target.value)} placeholder="https://payme.uz/…" inputMode="url" autoComplete="off" maxLength={DONATION_LIMITS.url} /></label>
      <h4 className="admin-donation-group">Koreya</h4>
      <label className="device-field"><span>Bank nomi</span>
        <input id="donation-kr-bank" value={form.krBank} onChange={(e) => set("krBank")(e.target.value)} placeholder="Masalan: KB Kookmin, Shinhan, KakaoBank" autoComplete="off" maxLength={DONATION_LIMITS.bank} /></label>
      <label className="device-field"><span>Hisob raqami</span>
        <input id="donation-kr-account" value={form.krAccount} onChange={(e) => set("krAccount")(e.target.value)} placeholder="110-123-456789" inputMode="numeric" autoComplete="off" maxLength={DONATION_LIMITS.account} /></label>
      <label className="device-field"><span>Hisob egasi</span>
        <input id="donation-kr-holder" value={form.krHolder} onChange={(e) => set("krHolder")(e.target.value)} placeholder="Ism Familiya (bankdagidek)" autoComplete="off" maxLength={DONATION_LIMITS.holder} /></label>
      <label className="device-field"><span>Qisqa izoh (oynada chiqadi)</span>
        <textarea id="donation-note" rows={3} value={form.note} onChange={(e) => set("note")(e.target.value)} placeholder="Masalan: yordamingiz nimaga ishlatilishi" maxLength={DONATION_LIMITS.note} /></label>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <button className="admin-add-book" disabled={busy}>{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
    </form>
  );
}

function LinksForm({ initial }: { initial: SiteLinks }) {
  const [form, setForm] = useState<Record<SocialKey, string>>({ telegram: initial.telegram ?? "", youtube: initial.youtube ?? "", instagram: initial.instagram ?? "", facebook: initial.facebook ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await saveSiteLinks(form);
      notifySiteChanged();
      toast.success("Havolalar saqlandi");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-panel admin-site" onSubmit={(e) => void submit(e)}>
      {SOCIAL_KEYS.map((key) => {
        const Icon = ICONS[key];
        return (
          <label className="device-field" key={key}>
            <span><Icon size={16} /> {SOCIAL_LABELS[key]}</span>
            <input value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} placeholder={HINTS[key]} inputMode="url" autoComplete="off" maxLength={300} />
          </label>
        );
      })}
      {error && <p className="admin-error" role="alert">{error}</p>}
      <button className="admin-add-book" disabled={busy}>{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
    </form>
  );
}
