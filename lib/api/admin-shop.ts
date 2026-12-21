/**
 * Kitob bozori: xodim hozir qaysi do'konni boshqarayotgani («Do‘konim»). Barcha xodim so'rovlari (buyurtmalar,
 * chat, sozlamalar, kitoblar) shu do'kon uchun `?shop=<id>` bilan ketadi. Tanlov qurilmada eslab qolinadi.
 */
"use client";

import { useSyncExternalStore } from "react";
import { MAIN_SHOP_ID } from "@/shared/contract";

const KEY = "bir-admin-shop";
let current = MAIN_SHOP_ID;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    current = window.localStorage.getItem(KEY) || MAIN_SHOP_ID;
  } catch {
    /* saqlash yopiq — asosiy do'kon */
  }
}

export function getAdminShop(): string {
  load();
  return current;
}

export function setAdminShop(shopId: string): void {
  load();
  if (shopId === current) return;
  current = shopId;
  try {
    window.localStorage.setItem(KEY, shopId);
  } catch {
    /* jim */
  }
  listeners.forEach((fn) => fn());
}

export function useAdminShop(): string {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    getAdminShop,
    () => MAIN_SHOP_ID,
  );
}

/** Xodim so'rovi manziliga do'konni qo'shadi: `/admin/orders?status=new` → `/admin/orders?status=new&shop=<id>`. */
export function forShop(path: string, shopId = getAdminShop()): string {
  return `${path}${path.includes("?") ? "&" : "?"}shop=${encodeURIComponent(shopId)}`;
}
