/**
 * Joriy bo'limni brauzer yorlig'i (sessionStorage) ichida eslab qoladi: sahifa qayta yuklansa,
 * foydalanuvchi bosh sahifaga emas, turgan joyiga qaytadi. Yangi yorliq yoki ilovani qayta ochish
 * — bosh sahifadan boshlanadi. Manzil (URL) va brauzer tarixi o'zgarmaydi.
 */
const KEY = "birilm:nav:v1";

/** Bir Ilm bo'limlari (page.tsx `go`). */
export const MAIN_TABS = ["home", "community", "shelf", "talks", "profile", "about", "leaders", "admin"] as const;
export type MainTab = (typeof MAIN_TABS)[number];

/** Do'kon ichidagi holat: book-store.tsx o'zi yozadi va o'qiydi (shakli o'sha yerda tekshiriladi). */
/** `adminPage` — «Admin boshqaruvi»dagi ochiq bo'lim (admin-center.tsx tekshiradi). */
export type NavMemory = { tab: MainTab; store: boolean; storeState: unknown; adminPage: unknown };

const EMPTY: NavMemory = { tab: "home", store: false, storeState: null, adminPage: null };

export const toMainTab = (value: unknown): MainTab => (MAIN_TABS.includes(value as MainTab) ? (value as MainTab) : "home");

export function readNav(): NavMemory {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as Partial<NavMemory> | null;
    if (!raw || typeof raw !== "object") return EMPTY;
    return {
      tab: toMainTab(raw.tab),
      store: raw.store === true,
      storeState: raw.storeState ?? null,
      adminPage: raw.adminPage ?? null,
    };
  } catch {
    return EMPTY;
  }
}

/** `tab` — istalgan bo'lim nomi: noma'lumi o'qishda bosh sahifaga aylanadi. */
export function writeNav(patch: { tab?: string; store?: boolean; storeState?: unknown; adminPage?: unknown }): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ ...readNav(), ...patch }));
  } catch {
    // Xotira yopiq (maxfiy rejim) — eslab qolinmaydi, xolos.
  }
}
