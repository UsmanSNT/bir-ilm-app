/**
 * Joriy bo'limni brauzer yorlig'i (sessionStorage) ichida eslab qoladi: sahifa qayta yuklansa,
 * foydalanuvchi bosh sahifaga emas, turgan joyiga qaytadi. Yangi yorliq yoki ilovani qayta ochish
 * — bosh sahifadan boshlanadi. Manzil (URL) va brauzer tarixi o'zgarmaydi.
 */
const KEY = "birilm:nav:v1";

/** Bir Ilm bo'limlari (page.tsx `go`). */
export const MAIN_TABS = ["home", "community", "shelf", "talks", "profile", "about", "leaders"] as const;
export type MainTab = (typeof MAIN_TABS)[number];

/** Do'kon ichidagi holat: book-store.tsx o'zi yozadi va o'qiydi (shakli o'sha yerda tekshiriladi). */
export type NavMemory = { tab: MainTab; store: boolean; storeState: unknown };

const EMPTY: NavMemory = { tab: "home", store: false, storeState: null };

export function readNav(): NavMemory {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as Partial<NavMemory> | null;
    if (!raw || typeof raw !== "object") return EMPTY;
    return {
      tab: MAIN_TABS.includes(raw.tab as MainTab) ? (raw.tab as MainTab) : "home",
      store: raw.store === true,
      storeState: raw.storeState ?? null,
    };
  } catch {
    return EMPTY;
  }
}

/** `tab` — istalgan bo'lim nomi: noma'lumi o'qishda bosh sahifaga aylanadi. */
export function writeNav(patch: { tab?: string; store?: boolean; storeState?: unknown }): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ ...readNav(), ...patch }));
  } catch {
    // Xotira yopiq (maxfiy rejim) — eslab qolinmaydi, xolos.
  }
}
