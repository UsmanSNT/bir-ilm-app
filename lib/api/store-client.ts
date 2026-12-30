/** Book Store uchun REST yordamchilari va hook'lar (web va mobil ilova uchun bir xil). */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  priceOf,
  STORE_LIMITS,
  type AddressInput,
  type AddressPatch,
  type AdminInbox,
  type AdminInboxFilter,
  type AdminShop,
  type AdminStoreChat,
  type BannerInput,
  type CartLine,
  type ConversationPatch,
  type DashboardPeriod,
  type MyReview,
  type MyShop,
  type MarketSlide,
  type ShopBanner,
  type ShopCreateInput,
  type ShopDetail,
  type ShopPatchInput,
  type ShopStatus,
  type ShopSummary,
  type OrderStatus,
  type PlaceOrderInput,
  type QuickReply,
  type QuickReplyInput,
  type ReceiptDecision,
  type ReviewInput,
  type ReviewSummary,
  type StaffInput,
  type StoreAddress,
  type StoreAiInput,
  type ShopStats,
  type StatsPeriod,
  type StoreAttention,
  type StoreBook,
  type StoreChat,
  type StoreDashboard,
  type StoreInbox,
  type StoreMe,
  type StoreMessage,
  type StoreOrder,
  type StoreProfile,
  type StoreProfileInput,
  type StorePublicSettings,
  type StoreSettings,
  type StoreStaffCandidate,
  type StoreStaffMember,
  type WishlistItem,
} from "@/shared/contract";
import { forShop, getAdminShop, useAdminShop } from "./admin-shop";
import { API_PREFIX, absoluteUrl } from "./config";
import { useStoreRefresh, type StoreChange } from "./store-live";
import { IMAGE_SIDES, shrinkImage } from "../shrink-image";

type Envelope<T> = { data?: T; error?: { code?: string; message?: string; fields?: Record<string, string[]> } };

/** Server xatosi: `status` 401 bo'lsa — kirish kerak. */
export class StoreError extends Error {
  constructor(message: string, readonly status: number, readonly fields: Record<string, string[]> = {}) {
    super(message);
    this.name = "StoreError";
  }
}

export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_PREFIX}${path}`, {
      credentials: "include",
      cache: "no-store",
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new StoreError("Internet aloqasini tekshiring.", 0);
  }
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.data === undefined) {
    const fields = body.error?.fields ?? {};
    // Maydon xatosi bo'lsa — birinchisini ko'rsatamiz (masalan, «omborda 2 ta qoldi»).
    const detail = Object.values(fields).flat()[0];
    throw new StoreError(detail ?? body.error?.message ?? "So'rov bajarilmadi.", res.status, fields);
  }
  return body.data;
}

export const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
const enc = encodeURIComponent;

const withAbsoluteCover = (book: StoreBook): StoreBook => ({ ...book, coverUrl: absoluteUrl(book.coverUrl) });

export const STORE_CHANGED = "bir-store-changed";
export const notifyStoreChanged = () => window.dispatchEvent(new Event(STORE_CHANGED));

// ── Vitrina ──────────────────────────────────────────────────────────

/** Vitrina (sharh yozilganda yoki narx o'zgarganda qayta yuklanadi). Kitob bozori: barcha faol do'konlar kitoblari. */
export function useStoreBooks() {
  const [state, setState] = useState<{ items: StoreBook[]; loading: boolean; error: string }>({ items: [], loading: true, error: "" });
  const reload = useCallback(() => {
    call<{ items: StoreBook[] }>("/store/books")
      .then((data) => setState({ items: data.items.map(withAbsoluteCover), loading: false, error: "" }))
      .catch((e: Error) => setState((s) => ({ ...s, loading: false, error: e.message })));
  }, []);
  useEffect(() => {
    reload();
    window.addEventListener(STORE_CHANGED, reload);
    window.addEventListener("bir-catalog-changed", reload);
    return () => {
      window.removeEventListener(STORE_CHANGED, reload);
      window.removeEventListener("bir-catalog-changed", reload);
    };
  }, [reload]);
  return { ...state, reload };
}

/** Do'kon shartlari: yetkazish narxi, bepul chegara, olib ketish, ish vaqti. `shopId` — qaysi do'kon (yo'q — asosiy). */
export function useStorePublicSettings(shopId?: string | null): StorePublicSettings | null {
  const [settings, setSettings] = useState<StorePublicSettings | null>(null);
  useEffect(() => {
    let alive = true;
    call<StorePublicSettings>(`/store/settings${shopId ? `?shop=${enc(shopId)}` : ""}`).then((s) => { if (alive) setSettings(s); }).catch(() => undefined);
    return () => { alive = false; };
  }, [shopId]);
  return settings;
}

// ── Do'konlar (Kitob bozori) ─────────────────────────────────────────

const withLogo = <T extends { logoUrl: string | null }>(shop: T): T => ({ ...shop, logoUrl: absoluteUrl(shop.logoUrl) });

export const fetchShops = () => call<{ items: ShopSummary[] }>("/store/shops").then((d) => d.items.map(withLogo));
export const fetchShop = (slug: string) => call<ShopDetail>(`/store/shops/${enc(slug)}`).then(withLogo);
export const createShop = (input: ShopCreateInput) => call<MyShop>("/store/shops", json("POST", input));
/** Xodim: joriy boshqarilayotgan do'kon ma'lumotini tahrirlash. */
export const updateMyShop = (input: ShopPatchInput, shopId?: string) => call<ShopDetail>(forShop("/store/admin/shop", shopId), json("PATCH", input)).then(withLogo);
/** Bir Ilm admini: barcha do'konlar va arizalar; holatni o'zgartirish. */
export const fetchAllShops = () => call<{ items: AdminShop[] }>("/admin/shops").then((d) => d.items.map(withLogo));
export const setShopStatus = (id: string, status: ShopStatus) =>
  call<{ items: AdminShop[] }>(`/admin/shops/${enc(id)}`, json("PATCH", { status })).then((d) => d.items.map(withLogo));

/** Faol do'konlar ro'yxati (vitrina). */
export function useShops(): { shops: ShopSummary[]; loading: boolean; reload: () => void } {
  const [state, setState] = useState<{ shops: ShopSummary[]; loading: boolean }>({ shops: [], loading: true });
  const reload = useCallback(() => {
    fetchShops().then((shops) => setState({ shops, loading: false })).catch(() => setState((s) => ({ ...s, loading: false })));
  }, []);
  useEffect(() => {
    reload();
    window.addEventListener(STORE_CHANGED, reload);
    return () => window.removeEventListener(STORE_CHANGED, reload);
  }, [reload]);
  return { ...state, reload };
}

// ── Market bannerlari ────────────────────────────────────────────────

export const withImages = <T extends { imageUrl: string | null }>(d: { items: T[] }): T[] => d.items.map((b) => ({ ...b, imageUrl: absoluteUrl(b.imageUrl) }));

/** Market tepasidagi slaydlar; yuklanmasa — bo'sh. `ready` — birinchi javob keldi. */
export function useBanners(): { banners: MarketSlide[]; ready: boolean } {
  const [state, setState] = useState<{ banners: MarketSlide[]; ready: boolean }>({ banners: [], ready: false });
  useEffect(() => {
    let alive = true;
    const load = () => {
      call<{ items: MarketSlide[] }>("/store/banners")
        .then((d) => { if (alive) setState({ banners: withImages(d), ready: true }); })
        .catch(() => { if (alive) setState((s) => ({ ...s, ready: true })); });
    };
    load();
    window.addEventListener(STORE_CHANGED, load);
    return () => { alive = false; window.removeEventListener(STORE_CHANGED, load); };
  }, []);
  return state;
}

/** Xodim: joriy do'kon bannerlari. */
export const fetchMyBanners = () => call<{ items: ShopBanner[] }>(forShop("/store/admin/banners")).then(withImages);
export const saveBanner = (id: number | null, input: BannerInput): Promise<{ id: number; items: ShopBanner[] }> =>
  call<{ id?: number; items: ShopBanner[] }>(forShop(`/store/admin/banners${id ? `/${id}` : ""}`), json(id ? "PUT" : "POST", input))
    .then((d) => ({ id: id ?? d.id!, items: withImages(d) }));
export const deleteBanner = (id: number) => call<{ items: ShopBanner[] }>(forShop(`/store/admin/banners/${id}`), { method: "DELETE" }).then(withImages);
export const uploadBannerImage = (id: number, file: Blob) =>
  call<{ items: ShopBanner[] }>(forShop(`/store/admin/banners/${id}/image`), { method: "POST", headers: { "Content-Type": file.type }, body: file }).then(withImages);

/** Bitta do'kon sahifasi. */
export function useShop(slug: string | null): { shop: ShopDetail | null; error: string } {
  // Javob qaysi do'kon uchun ekani saqlanadi: boshqa do'konga o'tilganda eskisi ko'rinmaydi.
  const [state, setState] = useState<{ slug: string; shop: ShopDetail | null; error: string } | null>(null);
  useEffect(() => {
    if (!slug) return;
    let alive = true;
    fetchShop(slug)
      .then((shop) => { if (alive) setState({ slug, shop, error: "" }); })
      .catch((e: Error) => { if (alive) setState({ slug, shop: null, error: e.message }); });
    return () => { alive = false; };
  }, [slug]);
  return state && state.slug === slug ? { shop: state.shop, error: state.error } : { shop: null, error: "" };
}

// ── Savat ────────────────────────────────────────────────────────────

/**
 * Savat: o'zgarish darhol ekranda, serverga qisqa kechikish bilan yoziladi
 * (tez-tez bosilganda bitta so'rov). Server rad etsa — server holatiga qaytadi.
 */
export function useCart(books: StoreBook[]) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<CartLine[] | null>(null);

  const load = useCallback(() => {
    call<{ items: CartLine[] }>("/store/cart")
      .then((data) => setLines(data.items))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);
  useEffect(load, [load]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const items = pending.current;
    pending.current = null;
    if (!items) return;
    try {
      const data = await call<{ items: CartLine[] }>("/store/cart", json("PUT", { items }));
      if (!pending.current) setLines(data.items);
    } catch {
      load();
    }
  }, [load]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const update = useCallback((next: CartLine[]) => {
    setLines(next);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 400);
  }, [flush]);

  const byId = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  /** Ombordan ortiq qo'yib bo'lmaydi (ombor cheklanmagan bo'lsa — umumiy chegara). */
  const limitOf = useCallback((bookId: string) => {
    const stock = byId.get(bookId)?.stock;
    return stock == null ? STORE_LIMITS.maxQty : Math.min(STORE_LIMITS.maxQty, stock);
  }, [byId]);

  const setQty = useCallback((bookId: string, qty: number) => {
    const clamped = Math.min(Math.max(0, qty), limitOf(bookId));
    const exists = lines.some((l) => l.bookId === bookId);
    const next = clamped === 0
      ? lines.filter((l) => l.bookId !== bookId)
      : exists ? lines.map((l) => (l.bookId === bookId ? { ...l, qty: clamped } : l)) : [...lines, { bookId, qty: clamped }];
    update(next);
  }, [lines, update, limitOf]);

  const add = useCallback((bookId: string) => {
    const current = lines.find((l) => l.bookId === bookId)?.qty ?? 0;
    setQty(bookId, current + 1);
  }, [lines, setQty]);

  const items = useMemo(
    () => lines.flatMap((l) => { const book = byId.get(l.bookId); return book ? [{ book, qty: l.qty }] : []; }),
    [lines, byId],
  );
  const count = items.reduce((sum, l) => sum + l.qty, 0);
  const total = items.reduce((sum, l) => sum + priceOf(l.book) * l.qty, 0);
  /** Chegirmasiz narx bilan farqi (tejalgan summa). */
  const saved = items.reduce((sum, l) => sum + (l.book.price - priceOf(l.book)) * l.qty, 0);

  /** Buyurtmadan oldin: kutilayotgan o'zgarish serverga yetib borsin (summa serverdagi savatdan). */
  const commit = flush;
  const clear = useCallback(() => { pending.current = null; setLines([]); }, []);
  const qtyOf = useCallback((bookId: string) => lines.find((l) => l.bookId === bookId)?.qty ?? 0, [lines]);

  return { ready, items, count, total, saved, setQty, add, qtyOf, limitOf, commit, clear, reload: load };
}

// ── Buyurtmalar, profil, manzillar ──────────────────────────────────

export const fetchOrders = () => call<{ items: StoreOrder[] }>("/store/orders").then((d) => d.items);
export const placeOrder = (input: PlaceOrderInput) => call<StoreOrder>("/store/orders", json("POST", input));
/** Xaridor to'lovdan oldin bekor qiladi; sabab ixtiyoriy (xodimlarga chatda ko'rinadi). */
export const cancelOrder = (id: string, reason = "") => call<StoreOrder>(`/store/orders/${enc(id)}/cancel`, json("POST", { reason }));
export const fetchMyReviews = () => call<{ items: MyReview[] }>("/store/reviews").then((d) => d.items);

export const fetchStoreProfile = () => call<StoreProfile>("/store/profile");
export const saveStoreProfile = (input: StoreProfileInput) => call<StoreProfile>("/store/profile", json("PUT", input));

export const fetchAddresses = () => call<{ items: StoreAddress[] }>("/store/addresses").then((d) => d.items);
export const addAddress = (input: AddressInput) => call<{ items: StoreAddress[] }>("/store/addresses", json("POST", input)).then((d) => d.items);
export const updateAddress = (id: number, input: AddressPatch) => call<{ items: StoreAddress[] }>(`/store/addresses/${id}`, json("PATCH", input)).then((d) => d.items);
export const deleteAddress = (id: number) => call<{ items: StoreAddress[] }>(`/store/addresses/${id}`, { method: "DELETE" }).then((d) => d.items);

/** Xaridorning buyurtmalari: jonli yangilanadi (holat o'zgarishi, yangi javob). */
export function useMyOrders(enabled: boolean) {
  const [orders, setOrders] = useState<StoreOrder[] | null>(null);
  const reload = useCallback(() => { fetchOrders().then(setOrders).catch(() => setOrders((prev) => prev ?? [])); }, []);
  useEffect(() => { if (enabled) reload(); }, [enabled, reload]);
  useStoreRefresh(reload, { enabled });
  return { orders: enabled ? orders : [], reload };
}

// ── Javonim (saqlanganlar) ──────────────────────────────────────────
// Bitta modul darajasidagi holat: kitob kartasidagi belgi va Javonim ekrani bir xil ko'radi.

let wishlist: WishlistItem[] = [];
let wishlistLoaded = false;
const wishlistListeners = new Set<() => void>();
const emitWishlist = () => wishlistListeners.forEach((fn) => fn());

function loadWishlist() {
  call<{ items: WishlistItem[] }>("/store/wishlist")
    .then((d) => { wishlist = d.items; wishlistLoaded = true; emitWishlist(); })
    .catch(() => undefined);
}

export function useWishlist() {
  const items = useSyncExternalStore(
    (fn) => {
      wishlistListeners.add(fn);
      if (!wishlistLoaded) loadWishlist();
      return () => { wishlistListeners.delete(fn); };
    },
    () => wishlist,
    () => wishlist,
  );
  const has = useCallback((bookId: string) => items.some((i) => i.bookId === bookId), [items]);
  const toggle = useCallback(async (bookId: string, saved: boolean, notify?: boolean) => {
    const before = wishlist;
    // Darhol ekranda; server rad etsa — qaytadi.
    wishlist = saved
      ? (wishlist.some((i) => i.bookId === bookId) ? wishlist.map((i) => (i.bookId === bookId && notify !== undefined ? { ...i, notify } : i)) : [{ bookId, notify: notify ?? false, priceAtSave: 0, savedAt: new Date().toISOString() }, ...wishlist])
      : wishlist.filter((i) => i.bookId !== bookId);
    emitWishlist();
    try {
      const d = await call<{ items: WishlistItem[] }>("/store/wishlist", json("PUT", { bookId, saved, ...(notify === undefined ? {} : { notify }) }));
      wishlist = d.items;
    } catch (e) {
      wishlist = before;
      throw e;
    } finally {
      emitWishlist();
    }
  }, []);
  return { items, has, toggle };
}

// ── Sharhlar va AI ──────────────────────────────────────────────────

export const fetchReviews = (bookId: string) => call<ReviewSummary>(`/books/${enc(bookId)}/reviews`);
export const saveReview = (bookId: string, input: ReviewInput) => call<ReviewSummary>(`/books/${enc(bookId)}/reviews`, json("PUT", input));
export const deleteReview = (bookId: string) => call<ReviewSummary>(`/books/${enc(bookId)}/reviews`, { method: "DELETE" });
/** Sharhga «Foydali» ovozi (qo'yish / olib tashlash); kitobning yangilangan sharhlari qaytadi. */
export const voteReview = (reviewId: number, helpful: boolean) => call<ReviewSummary>(`/store/reviews/${reviewId}/vote`, json("PUT", { helpful }));
export const askStoreAi = (input: StoreAiInput) => call<{ text: string }>("/store/ai", json("POST", input)).then((d) => d.text);

/** Takroriy yuborishda bir xil bo'ladigan buyurtma raqami. */
export const newOrderId = () => `BI-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;

// ── Do'kon chati (xaridor) ──────────────────────────────────────────

/** `orderId` berilsa — shu buyurtmaning yozishmasi, aks holda umumiy savollar. */
const orderQuery = (orderId?: string | null) => (orderId ? `&order=${enc(orderId)}` : "");

/** `shopId` — umumiy yozishma qaysi do'kon bilan (buyurtma yozishmasida e'tiborga olinmaydi). */
const shopQuery = (shopId?: string | null) => (shopId ? `&shop=${enc(shopId)}` : "");

export const fetchChat = (after = 0, orderId?: string | null, shopId?: string | null) =>
  call<StoreChat>(`/store/chat?after=${after}${orderQuery(orderId)}${orderId ? "" : shopQuery(shopId)}`);
export const fetchInbox = () => call<StoreInbox>("/store/inbox");
export const sendChatMessage = (body: string, options: { bookId?: string; orderId?: string | null; viaAi?: boolean; shopId?: string | null } = {}) =>
  call<StoreMessage>("/store/chat", json("POST", {
    body,
    ...(options.shopId && !options.orderId ? { shopId: options.shopId } : {}),
    ...(options.bookId ? { bookId: options.bookId } : {}),
    ...(options.orderId ? { orderId: options.orderId } : {}),
    ...(options.viaAi ? { via: "ai" } : {}),
  }));
export const sendChatImage = async (original: File, orderId?: string | null, receipt = false, shopId?: string | null) => {
  const file = await shrinkImage(original, IMAGE_SIDES.chat);
  return call<StoreMessage>(`/store/chat/image?${orderQuery(orderId).slice(1)}${receipt ? "&receipt=1" : ""}${orderId ? "" : shopQuery(shopId)}`, { method: "POST", body: file, headers: { "Content-Type": file.type } });
};

/** O'z xabarini tahrirlash / o'chirish (xaridor va xodim uchun bir xil). */
export const editChatMessage = (id: number, body: string) => call<StoreMessage>(`/store/chat/messages/${id}`, json("PATCH", { body }));
export const deleteChatMessage = (id: number) => call<StoreMessage>(`/store/chat/messages/${id}`, { method: "DELETE" });

/** Xaridorning barcha yozishmalari (umumiy + har buyurtma). Jonli yangilanadi. */
export function useStoreInbox(enabled: boolean): { inbox: StoreInbox | null; reload: () => void } {
  const [inbox, setInbox] = useState<StoreInbox | null>(null);
  const reload = useCallback(() => { fetchInbox().then(setInbox).catch(() => undefined); }, []);
  useEffect(() => { if (enabled) reload(); }, [enabled, reload]);
  useStoreRefresh(reload, { enabled });
  return { inbox: enabled ? inbox : null, reload };
}

// ── Do'kon xodimlari ────────────────────────────────────────────────

/** Rol va huquqlar xodim hozir boshqarayotgan do'kon uchun (`?shop=`); `shops` — barcha do'konlari. */
export const fetchStoreMe = () => call<StoreMe>(forShop("/store/me"));

const NOT_STAFF: StoreMe = { shopId: "main", role: null, can: { orders: false, chat: false, books: false, settings: false, staff: false }, shops: [] };

/** Joriy foydalanuvchining do'kondagi roli (Bir Ilm rolidan mustaqil). Mehmon/xaridor — `role: null`. */
export function useStoreMe(enabled: boolean, shopId: string = getAdminShop(), nonce = 0): StoreMe | null {
  const [me, setMe] = useState<StoreMe | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    // Xatoda — oddiy xaridor: kutish holati cheksiz qolmasin.
    call<StoreMe>(forShop("/store/me", shopId)).then((m) => { if (alive) setMe(m); }).catch(() => { if (alive) setMe(NOT_STAFF); });
    return () => { alive = false; };
  }, [enabled, shopId, nonce]);
  return enabled ? me : null;
}

export const fetchAdminOrders = (status?: OrderStatus) =>
  call<{ items: StoreOrder[] }>(forShop(`/admin/orders${status ? `?status=${status}` : ""}`)).then((d) => d.items);
export const setAdminOrderStatus = (id: string, status: OrderStatus) => call<StoreOrder>(forShop(`/admin/orders/${enc(id)}`), json("PATCH", { status }));

export const fetchAdminThread = (userId: string, after = 0, orderId?: string | null) =>
  call<AdminStoreChat>(forShop(`/admin/store-chat/${enc(userId)}?after=${after}${orderQuery(orderId)}`));
export const sendAdminReply = (userId: string, body: string, orderId?: string | null) =>
  call<StoreMessage>(forShop(`/admin/store-chat/${enc(userId)}`), json("POST", { body, ...(orderId ? { orderId } : {}) }));
export const sendAdminImage = async (userId: string, original: File, orderId?: string | null) => {
  const file = await shrinkImage(original, IMAGE_SIDES.chat);
  return call<StoreMessage>(forShop(`/admin/store-chat/${enc(userId)}/image?${orderQuery(orderId).slice(1)}`), { method: "POST", body: file, headers: { "Content-Type": file.type } });
};

export const fetchAdminInbox = (filter: AdminInboxFilter) => call<AdminInbox>(forShop(`/store/admin/inbox?filter=${filter}`));
export const patchConversation = (input: ConversationPatch) => call<{ assigneeId: string | null; resolved: boolean }>(forShop("/store/admin/conversation"), json("PATCH", input));
export const sendRequisites = (userId: string, orderId?: string | null) =>
  call<StoreMessage>(forShop("/store/admin/requisites"), json("POST", { userId, ...(orderId ? { orderId } : {}) }));
export const reviewReceipt = (id: number, input: ReceiptDecision) =>
  call<{ message: StoreMessage; order: StoreOrder | null }>(forShop(`/store/admin/receipts/${id}`), json("POST", input));

export const fetchDashboard = (period: DashboardPeriod) => call<StoreDashboard>(forShop(`/store/admin/dashboard?period=${period}`)).then((d) => ({
  ...d,
  topBooks: d.topBooks.map((b) => ({ ...b, coverUrl: absoluteUrl(b.coverUrl) })),
}));
/** Statistika: xodimga — joriy do'kon; `shopId` berilsa — Bir Ilm admini istalgan do'konni ko'radi. */
export const fetchShopStats = (period: StatsPeriod, shopId?: string) =>
  call<ShopStats>(shopId ? `/admin/shops/${enc(shopId)}/stats?period=${period}` : forShop(`/store/admin/stats?period=${period}`))
    .then((d) => ({ ...d, books: d.books.map((b) => ({ ...b, coverUrl: absoluteUrl(b.coverUrl) })) }));
export const fetchStoreSettings = () => call<StoreSettings>(forShop("/store/admin/settings"));
export const saveStoreSettings = (input: StoreSettings) => call<StoreSettings>(forShop("/store/admin/settings"), json("PUT", input));
export const fetchQuickReplies = () => call<{ items: QuickReply[] }>(forShop("/store/admin/quick-replies")).then((d) => d.items);
export const addQuickReply = (input: QuickReplyInput) => call<{ items: QuickReply[] }>(forShop("/store/admin/quick-replies"), json("POST", input)).then((d) => d.items);
export const updateQuickReply = (id: number, input: QuickReplyInput) => call<{ items: QuickReply[] }>(forShop(`/store/admin/quick-replies/${id}`), json("PUT", input)).then((d) => d.items);
export const deleteQuickReply = (id: number) => call<{ items: QuickReply[] }>(forShop(`/store/admin/quick-replies/${id}`), { method: "DELETE" }).then((d) => d.items);
export const fetchStaff = () => call<{ items: StoreStaffMember[] }>(forShop("/store/admin/staff")).then((d) => d.items);
export const setStaff = (input: StaffInput) => call<{ items: StoreStaffMember[] }>(forShop("/store/admin/staff"), json("PUT", input)).then((d) => d.items);
export const removeStaff = (userId: string) => call<{ items: StoreStaffMember[] }>(forShop(`/store/admin/staff/${enc(userId)}`), { method: "DELETE" }).then((d) => d.items);
export const findStaffCandidates = (q: string) => call<{ items: StoreStaffCandidate[] }>(forShop(`/store/admin/staff/candidates?q=${enc(q)}`)).then((d) => d.items);

const EMPTY_ATTENTION: StoreAttention = { orders: 0, chats: 0, receipts: 0, total: 0 };

/**
 * Xodim uchun do'kon ichidagi nishonlar: yangi buyurtmalar, javobsiz yozishmalar, tekshiriladigan cheklar.
 * Faqat do'kon ichida ishlatiladi (Bir Ilm sarlavhasiga chiqmaydi). Jonli yangilanadi; oshsa — `onNew`.
 */
export function useStoreAttention(enabled: boolean, onNew?: (grew: { orders: number; chats: number; receipts: number }) => void): StoreAttention {
  const [state, setState] = useState<StoreAttention>(EMPTY_ATTENTION);
  const prev = useRef<StoreAttention | null>(null);
  const onNewRef = useRef(onNew);
  useEffect(() => { onNewRef.current = onNew; });
  const shop = useAdminShop();
  const reload = useCallback(() => {
    call<StoreAttention>(forShop("/store/admin/attention", shop)).then((next) => {
      const before = prev.current;
      prev.current = next;
      setState(next);
      if (before && onNewRef.current) {
        const grew = { orders: Math.max(0, next.orders - before.orders), chats: Math.max(0, next.chats - before.chats), receipts: Math.max(0, next.receipts - before.receipts) };
        if (grew.orders || grew.chats || grew.receipts) onNewRef.current(grew);
      }
    }).catch(() => undefined);
  }, [shop]);
  // Boshqa do'konga o'tilganda hisob boshidan (oshish deb bildirishnoma chiqmasin).
  useEffect(() => { prev.current = null; if (enabled) reload(); }, [enabled, reload]);
  useStoreRefresh(reload, { enabled });
  return enabled ? state : EMPTY_ATTENTION;
}

/** Jonli belgi shu yozishmaga tegishlimi (xodim oynasida). */
export const changeTouches = (change: StoreChange, userId: string) => change.userIds.includes(userId);
