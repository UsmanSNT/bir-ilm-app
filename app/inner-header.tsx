"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

/**
 * Ichki sahifaning yuqori paneli: «Orqaga», sarlavha va bitta amal (masalan, «Tahrirlash» yoki «Saqlash»).
 * Sahifa uni `useInnerHeader` bilan e'lon qiladi, ilova esa navbarga (telefonda) va sarlavha qatoriga
 * (kompyuterda) chiqaradi — sahifa ichida alohida «Orqaga» tugmasi bo'lmaydi.
 */
export type InnerHeaderAction = { label: string; onClick: () => void; disabled?: boolean; tone?: "soft" | "primary" };

export type InnerHeader = {
  title: string;
  onBack: () => void;
  action: InnerHeaderAction | null;
  /** Sahifani ulashish: amal yonidagi belgi tugma. */
  onShare: (() => void) | null;
};

export type InnerHeaderInput = {
  title: string;
  onBack: () => void;
  action?: InnerHeaderAction | null;
  onShare?: (() => void) | null;
};

type Entry = { id: symbol; level: number; header: InnerHeader };
type Register = (id: symbol, level: number, header: InnerHeader | null) => void;

const InnerHeaderContext = createContext<Register>(() => {});

/**
 * Ilova darajasida: ro'yxatga olingan panellar. Eng yuqori `level` ustun; teng bo'lsa — keyin e'lon qilingani.
 * Ichma-ich ko'rinishlar (masalan, sozlamalar ichidagi forma) shunday qilib tashqi sahifa panelini vaqtincha almashtiradi.
 */
export function useInnerHeaderHost() {
  const [entries, setEntries] = useState<readonly Entry[]>([]);
  const register = useCallback<Register>((id, level, header) => {
    setEntries((list) => {
      const index = list.findIndex((entry) => entry.id === id);
      if (!header) return index < 0 ? list : list.filter((entry) => entry.id !== id);
      const next = { id, level, header };
      if (index < 0) return [...list, next];
      const copy = list.slice();
      copy[index] = next;
      return copy;
    });
  }, []);
  const top = entries.reduce<Entry | null>((best, entry) => (!best || entry.level >= best.level ? entry : best), null);
  return { register, header: top?.header ?? null };
}

export const InnerHeaderProvider = InnerHeaderContext.Provider;

/**
 * Sahifa paneli. `header` null bo'lsa — panel e'lon qilinmaydi. Qayta chizilishda faqat sarlavha, amal nomi va holati
 * o'zgarganda yangilanadi; bosish funksiyalari esa doim eng so'nggisi chaqiriladi.
 */
export function useInnerHeader(header: InnerHeaderInput | null, level = 0) {
  const register = useContext(InnerHeaderContext);
  const [id] = useState(() => Symbol("inner-header"));
  const handlers = useRef({ back: header?.onBack, action: header?.action?.onClick, share: header?.onShare });
  useEffect(() => {
    handlers.current = { back: header?.onBack, action: header?.action?.onClick, share: header?.onShare };
  });

  const title = header?.title ?? null;
  const label = header?.action?.label ?? null;
  const disabled = header?.action?.disabled ?? false;
  const tone = header?.action?.tone ?? "soft";
  const shareable = Boolean(header?.onShare);

  useEffect(() => {
    register(id, level, title === null ? null : {
      title,
      onBack: () => handlers.current.back?.(),
      action: label === null ? null : { label, disabled, tone, onClick: () => handlers.current.action?.() },
      onShare: shareable ? () => handlers.current.share?.() : null,
    });
  }, [register, id, level, title, label, disabled, tone, shareable]);

  // Sahifa yopilganda panel ham olinadi.
  useEffect(() => () => register(id, 0, null), [register, id]);
}
