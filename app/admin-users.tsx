"use client";

import { useCallback, useEffect, useState } from "react";
import { Ban, Crown, RotateCcw, Search, ShieldCheck, Trash2 } from "lucide-react";
import { fetchAdminSummary, fetchAdminUsers, updateUserRole, updateUserStatus } from "@/lib/api/roles-client";
import { USER_ROLES, USER_ROLE_LABELS, type AdminUser, type AdminUsersSummary, type UserRole, type UserStatus } from "@/shared/contract/roles";
import { AdminConfirm, AdminTabs, adminTime, errorText } from "./admin-kit";

const PROVIDER_LABELS = { google: "Google", telegram: "Telegram", email: "Email" } as const;

type Kind = "guests" | "active" | "blocked" | "deleted";

const HINTS: Record<Kind, string> = {
  guests: "Hali ro‘yxatdan o‘tmaganlar (biror narsa yozgan yoki saqlagan mehmonlar). Shunchaki kirib chiqqanlar «Tashriflar» bo‘limida sanaladi.",
  active: "Email, Google yoki Telegram bilan kirganlar. Rol faqat shularga beriladi.",
  blocked: "Hisobiga kira olmaydi va barcha qurilmalaridan chiqarilgan. Yozgan postlari ko‘rinib turadi.",
  deleted: "Hisobiga kira olmaydi, postlari va profili hech kimga ko‘rinmaydi. Admin o‘chirgan hisobni tiklash mumkin; egasi o‘zi o‘chirgan bo‘lsa — ma’lumotlari yo‘q qilingan.",
};
const EMPTY: Record<Kind, string> = { guests: "Mehmon topilmadi.", active: "Aktiv foydalanuvchi topilmadi.", blocked: "Bloklanganlar yo‘q.", deleted: "O‘chirilganlar yo‘q." };

export default function AdminUsers({ selfId }: { selfId: string }) {
  const [kind, setKind] = useState<Kind>("active");
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [summary, setSummary] = useState<AdminUsersSummary | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; status: "blocked" | "deleted" } | null>(null);

  const loadSummary = useCallback(() => {
    fetchAdminSummary().then(setSummary).catch(() => {});
  }, []);
  useEffect(() => { loadSummary(); }, [loadSummary]);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      setStatus("loading");
      fetchAdminUsers(query, kind)
        .then((list) => { if (alive) { setUsers(list); setError(""); setStatus("ready"); } })
        .catch((e: Error) => { if (alive) { setError(e.message); setStatus("error"); } });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [query, kind]);

  async function run(id: string, action: () => Promise<void>) {
    setSaving(id);
    setError("");
    try {
      await action();
      loadSummary();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(null);
    }
  }

  const changeRole = (user: AdminUser, role: UserRole) => role !== user.role && void run(user.id, async () => {
    const updated = await updateUserRole(user.id, role);
    setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
  });
  /** Holat o'zgarsa, foydalanuvchi bu bo'limdan boshqasiga o'tadi. */
  const changeStatus = (user: AdminUser, next: UserStatus, reason = "") => void run(user.id, async () => {
    await updateUserStatus(user.id, { status: next, reason });
    setUsers((prev) => prev.filter((u) => u.id !== user.id));
    setConfirm(null);
  });

  const select = (next: Kind) => {
    if (next === kind) return;
    setKind(next);
    setUsers([]);
    setStatus("loading");
    setConfirm(null);
  };

  return (
    <>
      <AdminTabs
        label="Foydalanuvchilar holati"
        value={kind}
        onChange={select}
        tabs={[
          { id: "guests", label: "Mehmon", count: summary?.guests },
          { id: "active", label: "Aktiv", count: summary?.active },
          { id: "blocked", label: "Bloklangan", count: summary?.blocked },
          { id: "deleted", label: "O‘chirilgan", count: summary?.deleted },
        ]}
      />
      <p className="admin-hint">{HINTS[kind]}</p>
      {kind === "active" && summary && (
        <p className="admin-roles"><Crown size={14} aria-hidden="true" />Admin: <b>{summary.admins}</b><ShieldCheck size={14} aria-hidden="true" />{USER_ROLE_LABELS.moderator}: <b>{summary.moderators}</b></p>
      )}

      <label className="admin-search">
        <Search size={17} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={kind === "guests" ? "Ism yoki ID bo‘yicha qidirish" : "Ism, email yoki ID bo‘yicha qidirish"} aria-label="Foydalanuvchini qidirish" />
      </label>

      {error && <p className="admin-error" role="alert">{error}</p>}
      {status === "loading" && <p className="admin-empty">Yuklanmoqda…</p>}
      {status === "ready" && users.length === 0 && <p className="admin-empty">{EMPTY[kind]}</p>}

      <ul className="admin-users">
        {users.map((user) => {
          const self = user.id === selfId;
          const busy = saving === user.id;
          // Adminni bloklash uchun avval roli olinadi (server ham shuni talab qiladi).
          const locked = self || user.role === "admin";
          return (
            <li key={user.id}>
              <span className="admin-avatar">{user.name.slice(0, 1).toUpperCase() || "K"}</span>
              <span className="admin-user-info">
                <strong>{user.name}{self ? " (siz)" : ""}</strong>
                {user.accounts.length > 0 && (
                  <span className="admin-accounts">
                    {user.accounts.map((a) => (
                      <span key={`${a.provider}-${a.label}`} className={`admin-chip chip-${a.provider}`} title={a.label}>
                        <b>{PROVIDER_LABELS[a.provider]}</b> {a.label}
                      </span>
                    ))}
                  </span>
                )}
                {!user.registered && <small title={user.id}>{user.id.slice(0, 18)}…</small>}
                <span className="admin-meta">
                  {`Qo‘shilgan: ${adminTime(user.createdAt, false)}`}
                  {user.lastVisitAt ? ` · Oxirgi tashrif: ${adminTime(user.lastVisitAt)}` : ""}
                </span>
                {user.status !== "active" && (
                  <span className="admin-meta is-strong">
                    {user.status === "blocked" ? "Bloklangan" : "O‘chirilgan"}{user.statusAt ? `: ${adminTime(user.statusAt)}` : ""}{user.statusReason ? ` · ${user.statusReason}` : ""}
                  </span>
                )}
              </span>
              <div className="admin-user-actions">
                {kind === "active" && (
                  <div className="admin-role-switch" role="radiogroup" aria-label={`${user.name} roli`}>
                    {USER_ROLES.map((role) => (
                      <button key={role} type="button" role="radio" aria-checked={user.role === role} className={user.role === role ? `on role-${role}` : ""} disabled={self || busy} onClick={() => changeRole(user, role)}>
                        {USER_ROLE_LABELS[role]}
                      </button>
                    ))}
                  </div>
                )}
                {user.status !== "active" && (
                  <button type="button" className="admin-btn is-primary" disabled={busy} onClick={() => changeStatus(user, "active")}><RotateCcw size={14} aria-hidden="true" />{user.status === "blocked" ? "Blokdan chiqarish" : "Tiklash"}</button>
                )}
                {kind === "active" && !locked && (
                  <button type="button" className="admin-btn" disabled={busy} onClick={() => setConfirm({ id: user.id, status: "blocked" })}><Ban size={14} aria-hidden="true" />Bloklash</button>
                )}
                {user.status !== "deleted" && !locked && (
                  <button type="button" className="admin-btn is-danger-text" disabled={busy} onClick={() => setConfirm({ id: user.id, status: "deleted" })}><Trash2 size={14} aria-hidden="true" />O‘chirish</button>
                )}
              </div>
              {confirm?.id === user.id && (
                <AdminConfirm
                  key={confirm.status}
                  text={confirm.status === "blocked"
                    ? `${user.name} barcha qurilmalardan chiqariladi va hisobiga kira olmaydi. Sababni kirishga uringanda ko‘radi.`
                    : `${user.name} hisobi va postlari yashiriladi. Keyin «O‘chirilgan» bo‘limidan tiklash mumkin.`}
                  action={confirm.status === "blocked" ? "Bloklash" : "O‘chirish"}
                  reasonLabel="Sabab (ixtiyoriy)"
                  busy={busy}
                  onCancel={() => setConfirm(null)}
                  onConfirm={(reason) => changeStatus(user, confirm.status, reason)}
                />
              )}
            </li>
          );
        })}
      </ul>
      {status === "ready" && users.length === 100 && <p className="admin-hint">Oxirgi 100 tasi ko‘rsatildi. Boshqalarini qidiruv orqali toping.</p>}
    </>
  );
}
