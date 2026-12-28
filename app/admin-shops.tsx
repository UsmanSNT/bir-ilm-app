"use client";

import { useState } from "react";
import { Ban, Check, RotateCcw, Trash2 } from "lucide-react";
import { notifyStoreChanged, setShopStatus } from "@/lib/api/store-client";
import { MAIN_SHOP_ID, type AdminShop, type ShopStatus } from "@/shared/contract";
import { AdminConfirm, AdminTabs, adminTime, errorText } from "./admin-kit";
import { ShopMark } from "./store-market";

const HINTS: Record<ShopStatus, string> = {
  pending: "Yangi do‘kon ochish so‘rovlari. Tasdiqlangach do‘kon va kitoblari vitrinada chiqadi.",
  active: "Vitrinada ko‘rinib turgan do‘konlar.",
  suspended: "Vitrinadan olingan, yangi buyurtma qabul qilmaydi. Xodimlari eski buyurtmalarni yakunlay oladi.",
  deleted: "Hech kimga ko‘rinmaydi, xodimlari ham kira olmaydi. Buyurtmalar tarixi saqlanadi — tiklash mumkin.",
};
const EMPTY: Record<ShopStatus, string> = { pending: "Yangi ariza yo‘q.", active: "Aktiv do‘kon yo‘q.", suspended: "Bloklangan do‘kon yo‘q.", deleted: "O‘chirilgan do‘kon yo‘q." };

export default function AdminShops({ shops, error: loadError, onChange }: { shops: AdminShop[] | null; error?: string; onChange: (shops: AdminShop[]) => void }) {
  const [picked, setPicked] = useState<ShopStatus | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; status: "suspended" | "deleted" } | null>(null);

  const count = (status: ShopStatus) => shops?.filter((s) => s.status === status).length;
  // Tanlanmaguncha: yangi ariza bo'lsa — arizalar, bo'lmasa — aktivlar.
  const tab = picked ?? (count("pending") ? "pending" : "active");
  const list = shops?.filter((s) => s.status === tab) ?? [];

  async function change(shop: AdminShop, status: ShopStatus) {
    setSaving(shop.id);
    setError("");
    try {
      const next = await setShopStatus(shop.id, status);
      setPicked(tab);
      onChange(next);
      setConfirm(null);
      notifyStoreChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      <AdminTabs
        label="Do‘konlar holati"
        value={tab}
        onChange={(id) => { setPicked(id); setConfirm(null); }}
        tabs={[
          { id: "pending", label: "Arizalar", count: count("pending") },
          { id: "active", label: "Aktiv", count: count("active") },
          { id: "suspended", label: "Bloklangan", count: count("suspended") },
          { id: "deleted", label: "O‘chirilgan", count: count("deleted") },
        ]}
      />
      <p className="admin-hint">{HINTS[tab]}</p>
      {(error || loadError) && <p className="admin-error" role="alert">{error || loadError}</p>}
      {shops === null && !loadError && <p className="admin-empty">Yuklanmoqda…</p>}
      {shops !== null && !list.length && <p className="admin-empty">{EMPTY[tab]}</p>}
      <ul className="admin-users">
        {list.map((shop) => {
          const busy = saving === shop.id;
          return (
            <li key={shop.id}>
              <ShopMark shop={shop} size={40} />
              <span className="admin-user-info">
                <strong>{shop.name}</strong>
                <span className="admin-meta">/{shop.slug} · {shop.books} ta mahsulot</span>
                <span className="admin-meta">{shop.ownerName ? `Egasi: ${shop.ownerName} · ` : ""}Ochilgan: {adminTime(shop.createdAt, false)}</span>
              </span>
              {shop.id === MAIN_SHOP_ID ? <span className="admin-chip">Asosiy do‘kon</span> : (
                <div className="admin-user-actions">
                  {shop.status !== "active" && (
                    <button type="button" className="admin-btn is-primary" disabled={busy} onClick={() => void change(shop, "active")}>
                      {shop.status === "pending" ? <><Check size={14} aria-hidden="true" />Tasdiqlash</> : <><RotateCcw size={14} aria-hidden="true" />{shop.status === "suspended" ? "Blokdan chiqarish" : "Tiklash"}</>}
                    </button>
                  )}
                  {shop.status === "active" && <button type="button" className="admin-btn" disabled={busy} onClick={() => setConfirm({ id: shop.id, status: "suspended" })}><Ban size={14} aria-hidden="true" />Bloklash</button>}
                  {shop.status !== "deleted" && <button type="button" className="admin-btn is-danger-text" disabled={busy} onClick={() => setConfirm({ id: shop.id, status: "deleted" })}><Trash2 size={14} aria-hidden="true" />O‘chirish</button>}
                </div>
              )}
              {confirm?.id === shop.id && (
                <AdminConfirm
                  key={confirm.status}
                  text={confirm.status === "suspended"
                    ? `«${shop.name}» va kitoblari vitrinadan olinadi.`
                    : `«${shop.name}» vitrinadan olinadi va xodimlari uni boshqara olmaydi. Keyin «O‘chirilgan» bo‘limidan tiklash mumkin.`}
                  action={confirm.status === "suspended" ? "Bloklash" : "O‘chirish"}
                  busy={busy}
                  onCancel={() => setConfirm(null)}
                  onConfirm={() => void change(shop, confirm.status)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
