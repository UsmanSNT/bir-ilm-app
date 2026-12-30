"use client";

/** Profil → Xavfsizlik: bloklangan kitobxonlar va hisobni butunlay o'chirish. */
import { useEffect, useState, type FormEvent } from "react";
import { UserX } from "lucide-react";
import { toast } from "sonner";
import { absoluteUrl } from "@/lib/api/config";
import { deleteAccount, fetchBlocked, setUserBlocked } from "@/lib/api/safety-client";
import { closeLocalSession } from "@/lib/api/session";
import type { BlockedUser, Viewer } from "@/shared/contract";
import { PasswordField } from "./password-auth";

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export function BlockedList() {
  const [items, setItems] = useState<BlockedUser[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetchBlocked().then((list) => { if (live) setItems(list); }, (e) => { if (live) setError(message(e, "Yuklanmadi.")); });
    return () => { live = false; };
  }, []);

  async function unblock(user: BlockedUser) {
    setBusy(true);
    try {
      setItems(await setUserBlocked({ userId: user.id, blocked: false }));
      toast.success(`${user.name} blokdan chiqarildi.`);
    } catch (e) {
      toast.error(message(e, "Bajarilmadi."));
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="p-empty"><UserX /><h2>{error}</h2></div>;
  if (!items) return <div className="p-empty"><UserX /><h2>Yuklanmoqda…</h2></div>;
  if (!items.length) return <div className="p-empty"><UserX /><h2>Bloklanganlar yo‘q</h2><p>Kitobxonni post yoki izohi yonidagi menyudan bloklash mumkin.</p></div>;
  return (
    <ul className="safety-list">
      {items.map((user) => (
        <li key={user.id}>
          <span className="p-small-avatar">{user.avatarUrl ? <img src={absoluteUrl(user.avatarUrl)} alt="" referrerPolicy="no-referrer" /> : user.name.slice(0, 1).toUpperCase()}</span>
          <strong>{user.name}</strong>
          <button type="button" disabled={busy} onClick={() => void unblock(user)}>Blokdan chiqarish</button>
        </li>
      ))}
    </ul>
  );
}

export function DeleteAccountForm({ viewer }: { viewer: Viewer }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!confirm) return setError("Avval pastdagi katakni belgilang.");
    setBusy(true);
    setError("");
    try {
      await deleteAccount({ confirm: true, password, code });
      window.alert("Hisobingiz o‘chirildi.");
      await closeLocalSession();
    } catch (e) {
      setError(message(e, "O‘chirilmadi."));
      setBusy(false);
    }
  }

  return (
    <form className="pw-form safety-delete" onSubmit={(e) => void submit(e)} noValidate>
      <strong className="pw-title">Hisob butunlay o‘chadi, tiklab bo‘lmaydi</strong>
      <ul>
        <li>Profilingiz, postlaringiz, izohlaringiz, rasmlaringiz, mutolaa va viktorina natijalaringiz o‘chadi.</li>
        <li>Do‘kon bilan yozishma va manzillaringiz o‘chadi. Buyurtmaning faqat kitob, narx va holati ismingizsiz qoladi.</li>
        <li>Yakunlanmagan buyurtma bo‘lsa, uning manzili va telefoni buyurtma yakunlangach o‘chadi.</li>
      </ul>
      {viewer.hasPassword && <PasswordField id="delete-password" value={password} onChange={setPassword} autoComplete="current-password" label="Parolingiz" />}
      {viewer.twoFactor && <PasswordField id="delete-code" value={code} onChange={setCode} autoComplete="off" label="Ikki bosqichli himoya kodi" />}
      <label className="safety-check"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /><span>Tushundim, hisobimni butunlay o‘chiring</span></label>
      {error && <p className="pw-error" role="alert">{error}</p>}
      <button type="submit" className="button safety-danger" disabled={busy}>{busy ? "O‘chirilmoqda…" : "Hisobni o‘chirish"}</button>
    </form>
  );
}
