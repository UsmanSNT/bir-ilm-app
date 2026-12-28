"use client";

/**
 * Bir Ilm boshqaruv paneli: foydalanuvchilar, do'konlar, tashriflar va xavfsizlik.
 * Profil → «Boshqaruv paneli» va Book Store → «Hisobim» dan ochiladi (bitta panel, ikki kirish).
 */
import { useCallback, useEffect, useState } from "react";
import { BarChart3, ShieldAlert, Store, Users } from "lucide-react";
import { fetchSecurity } from "@/lib/api/roles-client";
import { fetchAllShops } from "@/lib/api/store-client";
import type { AdminShop, SecurityOverview } from "@/shared/contract";
import AdminSecurity from "./admin-security";
import AdminShops from "./admin-shops";
import AdminUsers from "./admin-users";
import AdminVisits from "./admin-visits";

export type AdminSection = "users" | "shops" | "visits" | "security";

const SECTIONS = [
  { id: "users", label: "Foydalanuvchilar", icon: Users },
  { id: "shops", label: "Do‘konlar", icon: Store },
  { id: "visits", label: "Tashriflar", icon: BarChart3 },
  { id: "security", label: "Xavfsizlik", icon: ShieldAlert },
] as const;

export default function AdminPanel({ selfId, initial = "users" }: { selfId: string; initial?: AdminSection }) {
  const [section, setSection] = useState<AdminSection>(initial);
  // Do'kon arizalari va xavfsizlik panel ochilishi bilan yuklanadi: yangilari bo'lim nomi yonida ko'rinsin.
  const [shops, setShops] = useState<AdminShop[] | null>(null);
  const [security, setSecurity] = useState<SecurityOverview | null>(null);
  const [errors, setErrors] = useState<{ shops?: string; security?: string }>({});

  const loadShops = useCallback(() => {
    fetchAllShops()
      .then((list) => { setShops(list); setErrors((e) => ({ ...e, shops: undefined })); })
      .catch((e: Error) => setErrors((prev) => ({ ...prev, shops: e.message })));
  }, []);
  const loadSecurity = useCallback(() => {
    fetchSecurity()
      .then((data) => { setSecurity(data); setErrors((e) => ({ ...e, security: undefined })); })
      .catch((e: Error) => setErrors((prev) => ({ ...prev, security: e.message })));
  }, []);
  useEffect(() => { loadShops(); loadSecurity(); }, [loadShops, loadSecurity]);

  const badges: Partial<Record<AdminSection, number>> = {
    shops: shops?.filter((s) => s.status === "pending").length,
    security: security?.open,
  };

  return (
    <div className="admin-panel">
      <nav className="admin-sections" aria-label="Boshqaruv bo‘limlari">
        {SECTIONS.map(({ id, label, icon: Icon }) => {
          const badge = badges[id];
          return (
            <button key={id} type="button" aria-current={section === id ? "page" : undefined} onClick={() => setSection(id)}>
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
              {badge ? <b aria-label={`${badge} ta yangi`}>{badge > 99 ? "99+" : badge}</b> : null}
            </button>
          );
        })}
      </nav>
      {section === "users" && <AdminUsers selfId={selfId} />}
      {section === "shops" && <AdminShops shops={shops} error={errors.shops} onChange={setShops} />}
      {section === "visits" && <AdminVisits />}
      {section === "security" && <AdminSecurity data={security} error={errors.security} onChange={setSecurity} onReload={loadSecurity} />}
    </div>
  );
}
