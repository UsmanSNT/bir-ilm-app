"use client";

/**
 * Book Store — Bir Ilm ichidagi alohida do'kon (D uslubi).
 * Xaridor: Bosh sahifa · Market · [Bir Ilm] · Savat · Hisobim (Javonim — Hisobim ichida). Ekranlar ustma-ust ochiladi (kitob, savat, chat…), «orqaga» yopadi.
 * Xodim (do'kon roli bor): «Hisobim → Do‘kon boshqaruvi» — Panel · Buyurtmalar · [Do‘kon] · Chat · Kitoblar.
 * Do'kon sozlamalari, rollari va bildirishnomalari Bir Ilm'dan alohida; faqat login umumiy.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart3, BookOpen, Home, LayoutGrid, MessageCircle, Package, Search, ShoppingBasket, Store, UserRound } from "lucide-react";
import { toast } from "sonner";
import { notifyCatalogChanged, useStoreCatalog } from "@/lib/api/books-client";
import { useViewer } from "@/lib/api/roles-client";
import {
  useBanners,
  useCart,
  useMyOrders,
  useStoreAttention,
  useStoreBooks,
  useStoreInbox,
  useShops,
  useStoreMe,
  useStorePublicSettings,
  useWishlist,
} from "@/lib/api/store-client";
import { setAdminShop, useAdminShop } from "@/lib/api/admin-shop";
import { resetStoreLive } from "@/lib/api/store-live";
import { useTrackSection } from "@/lib/api/visits-client";
import { inStock, MAIN_SHOP_ID, type MyShop, type ShopSummary, type StoreBook, type StoreMe, type StoreInboxItem, type StoreOrder, type VisitSection } from "@/shared/contract";
import BookEditor from "./book-editor";
import Dock, { type DockItem } from "./dock";
import { writeNav } from "./nav-memory";
import { LoginDialog } from "./login-dialog";
import { AccountHome, OrderScreen, OrdersScreen, ReviewsScreen, SettingsScreen, type AccountView } from "./store-account";
import { AdminBooks, AdminDashboard, AdminInboxScreen, AdminOrders, AdminThread, type AdminPreset, type AdminTab, type AdminThreadRef } from "./store-admin";
import AdminSettings from "./store-admin-settings";
import StoreAi from "./store-ai";
import StoreBookPage from "./store-book-page";
import StoreChatThread from "./store-chat";
import { CartScreen, CheckoutScreen, PlacedScreen } from "./store-checkout";
import { Empty, Loading, TopBar } from "./store-kit";
import { useMarketSlides } from "./store-carousel";
import StoreMessages from "./store-messages";
import { Catalog, Shelf, ShopHome, type CatalogPreset } from "./store-shop";
import { MyShopsScreen, ShopScreen, ShopsScreen, ShopSwitcher } from "./store-market";
import StoreStats from "./store-stats";

/** Bir Ilm'dan do'konning qaysi joyini ochish (bildirishnoma, profil havolasi). `nonce` — har safar qayta ochish uchun. */
export type StoreEntry = "home" | "messages" | "orders" | "admin" | "admin-chat" | "admin-orders";
/** Xodim bo'limlari: rol tasdiqlansa shu yorliqda ochiladi, aks holda xaridor «Hisobim»i. */
const ADMIN_ENTRY: Partial<Record<StoreEntry, AdminTab>> = { admin: "panel", "admin-chat": "chat", "admin-orders": "orders" };
const SECTION_ENTRY: Record<string, StoreEntry> = { messages: "messages", admin: "admin", "admin-chat": "admin-chat", "admin-orders": "admin-orders" };
/** "store:<bo'lim>" havolasidagi bo'lim nomi → kirish nuqtasi; noma'lumi — «Xaridlarim». */
export const storeEntryOf = (section: string): StoreEntry => SECTION_ENTRY[section] ?? "orders";
/** `restore` — sahifa qayta yuklanganda eslab qolingan do'kon holati (nav-memory.ts), tekshirilmagan. */
export type StoreRoute = { entry: StoreEntry; nonce: number; restore?: unknown };

/** Xodim paneli ustida ochiladigan sahifa. */
type AdminSubPage = "settings" | "stats" | null;

type BuyerTab = "home" | "catalog" | "shelf" | "account";
type View =
  | { name: "book"; id: string }
  | { name: "cart" }
  | { name: "checkout"; shopId?: string }
  | { name: "shops" }
  | { name: "shop"; slug: string }
  | { name: "my-shops" }
  | { name: "placed"; order: StoreOrder }
  | { name: "orders" }
  | { name: "order"; id: string }
  | { name: "reviews" }
  | { name: "settings" }
  | { name: "inbox" }
  | { name: "chat"; orderId: string | null; shopId?: string; shopName?: string; book?: { id: string; title: string } | null }
  | { name: "ai" };

const BUYER_TABS: readonly BuyerTab[] = ["home", "catalog", "shelf", "account"];
const ADMIN_TABS: readonly AdminTab[] = ["panel", "orders", "chat", "books"];

/** Qayta yuklanganda tiklanadigan holat. To'lov oraliq ekranlari (rasmiylashtirish, «buyurtma berildi») saqlanmaydi. */
type StoreMemory = {
  tab: BuyerTab;
  stack: View[];
  mode: "buyer" | "admin";
  adminTab: AdminTab;
  adminThread: AdminThreadRef | null;
  adminPage: AdminSubPage;
};

const id = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200;
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function keptView(v: unknown): v is View {
  if (!record(v)) return false;
  switch (v.name) {
    case "book":
    case "order":
      return id(v.id);
    case "cart":
    case "orders":
    case "reviews":
    case "settings":
    case "inbox":
    case "ai":
    case "shops":
    case "my-shops":
      return true;
    case "shop":
      return id(v.slug);
    case "chat":
      return (v.orderId === null || id(v.orderId)) && (v.shopId == null || id(v.shopId)) && (v.shopName == null || typeof v.shopName === "string") && (v.book == null || (record(v.book) && id(v.book.id) && id(v.book.title)));
    default:
      return false;
  }
}

function readMemory(raw: unknown): StoreMemory | null {
  if (!record(raw)) return null;
  const thread = raw.adminThread;
  return {
    tab: BUYER_TABS.includes(raw.tab as BuyerTab) ? (raw.tab as BuyerTab) : "home",
    stack: Array.isArray(raw.stack) ? raw.stack.filter(keptView).slice(-6) : [],
    mode: raw.mode === "admin" ? "admin" : "buyer",
    adminTab: ADMIN_TABS.includes(raw.adminTab as AdminTab) ? (raw.adminTab as AdminTab) : "panel",
    adminThread: record(thread) && id(thread.userId) && (thread.orderId === null || id(thread.orderId)) && typeof thread.title === "string"
      ? { userId: thread.userId, orderId: thread.orderId as string | null, title: thread.title.slice(0, 200) }
      : null,
    adminPage: raw.adminPage === "settings" || raw.adminPage === "stats" ? raw.adminPage : null,
  };
}

const firstStack = (route?: StoreRoute): View[] =>
  route?.entry === "messages" ? [{ name: "inbox" }] : route?.entry === "orders" ? [{ name: "orders" }] : [];

/** Tashriflar statistikasi uchun bo'lim: ochiq ekran, aks holda yorliq. */
const VIEW_SECTIONS: Record<View["name"], VisitSection> = {
  book: "store-book", cart: "store-cart", checkout: "store-checkout", placed: "store-orders", orders: "store-orders", order: "store-orders",
  shops: "store-shops", shop: "store-shops", "my-shops": "store-account", reviews: "store-account",
  settings: "store-account", inbox: "store-chat", chat: "store-chat", ai: "store-chat",
};
const TAB_SECTIONS: Record<BuyerTab, VisitSection> = { home: "store-home", catalog: "store-catalog", shelf: "store-account", account: "store-account" };

const scrollTop = () => window.scrollTo({ top: 0 });

export default function BookStore({ route, onBack, onAdminCenter }: { route?: StoreRoute; onBack: () => void; onAdminCenter: () => void }) {
  const viewer = useViewer();
  const signedIn = Boolean(viewer?.signedIn);
  // Xodim bir nechta do'konda ishlashi mumkin: boshqaruv tanlangan do'kon uchun (`?shop=`).
  const adminShop = useAdminShop();
  const [meNonce, setMeNonce] = useState(0);
  const me = useStoreMe(signedIn, adminShop, meNonce);
  const staff = Boolean(me?.role);
  // Tanlangan do'konda roli yo'q, lekin boshqa do'koni bor (masalan, yangi ochgan) — o'shanga o'tiladi.
  useEffect(() => {
    if (me && !me.role && me.shops.length && !me.shops.some((s) => s.id === adminShop)) setAdminShop(me.shops[0].id);
  }, [me, adminShop]);
  const birIlmAdmin = viewer?.role === "admin";

  // ── Xaridor holati ──
  const [memory] = useState(() => readMemory(route?.restore));
  const entryTab = route ? ADMIN_ENTRY[route.entry] : undefined;
  const [tab, setTab] = useState<BuyerTab>(memory?.tab ?? (route && route.entry !== "home" ? "account" : "home"));
  const [stack, setStack] = useState<View[]>(() => memory?.stack ?? firstStack(route));
  const [catalogPreset, setCatalogPreset] = useState<{ preset: CatalogPreset; key: number }>({ preset: {}, key: 0 });
  const [loginOpen, setLoginOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<string | null>(null);

  // ── Xodim holati ──
  const [mode, setMode] = useState<"buyer" | "admin">(memory?.mode ?? (entryTab ? "admin" : "buyer"));
  const [adminTab, setAdminTab] = useState<AdminTab>(memory?.adminTab ?? entryTab ?? "panel");
  const [adminPreset, setAdminPreset] = useState<{ preset: AdminPreset; key: number }>({ preset: {}, key: 0 });
  const [adminThread, setAdminThread] = useState<AdminThreadRef | null>(memory?.adminThread ?? null);
  const [adminPage, setAdminPage] = useState<AdminSubPage>(memory?.adminPage ?? null);
  const admin = staff && mode === "admin";
  // Xodim ko'rinishi so'ralgan, hisob yoki rol hali kelmagan: xaridor sahifasi bir lahza ham ko'rinmasin.
  // Pastki menyu (Bir Ilm'ga qaytish) shu payt ham ishlaydi.
  const roleLoading = mode === "admin" && (viewer === null || (signedIn && me === null));

  const store = useStoreBooks();
  const cart = useCart(store.items);
  const { shops, loading: shopsLoading, reload: reloadShops } = useShops();
  // Chat sarlavhasi uchun: ochiq yozishma qaysi do'kon bilan bo'lsa, o'sha do'kon shartlari.
  const chatTop = stack[stack.length - 1];
  const settings = useStorePublicSettings(chatTop?.name === "chat" ? chatTop.shopId ?? MAIN_SHOP_ID : MAIN_SHOP_ID);
  const wishlist = useWishlist();
  const { inbox, reload: reloadInbox } = useStoreInbox(signedIn);
  const { orders, reload: reloadOrders } = useMyOrders(signedIn);
  const attention = useStoreAttention(staff, (grew) => {
    const parts = [grew.orders && `${grew.orders} ta yangi buyurtma`, grew.chats && `${grew.chats} ta yangi xabar`, grew.receipts && `${grew.receipts} ta chek`].filter(Boolean);
    if (parts.length) toast.info(`Do‘kon: ${parts.join(", ")}`, { action: { label: "Ochish", onClick: () => { setMode("admin"); openAdminTab(grew.receipts ? "chat" : grew.orders ? "orders" : "chat", grew.receipts ? { chat: "payment" } : {}); } } });
  });

  // Qayta yuklanganda shu joyga qaytish uchun (nav-memory.ts).
  useEffect(() => {
    const kept: StoreMemory = { tab, stack: stack.filter(keptView), mode, adminTab, adminThread, adminPage };
    writeNav({ storeState: kept });
  }, [tab, stack, mode, adminTab, adminThread, adminPage]);

  // Hisobga kirilgach jonli ulanish yangi hisob bilan qayta ochiladi.
  useEffect(() => { resetStoreLive(); }, [signedIn]);

  const top = stack[stack.length - 1] ?? null;
  useTrackSection(roleLoading ? null : admin ? "store-admin" : top ? VIEW_SECTIONS[top.name] : TAB_SECTIONS[tab]);
  const push = (view: View) => { setStack((s) => [...s, view]); scrollTop(); };
  const replace = (view: View) => { setStack((s) => [...s.slice(0, -1), view]); scrollTop(); };
  const pop = () => {
    // Chatdan qaytilganda o'qilgan xabarlar soni darrov yangilansin.
    if (top?.name === "chat") { reloadInbox(); reloadOrders(); }
    setStack((s) => s.slice(0, -1));
    scrollTop();
  };
  const goTab = (next: BuyerTab) => { setTab(next); setStack([]); scrollTop(); };
  const needLogin = () => setLoginOpen(true);
  const openBook = (book: StoreBook) => push({ name: "book", id: book.id });
  const openCatalog = (preset: CatalogPreset) => { setCatalogPreset((p) => ({ preset, key: p.key + 1 })); goTab("catalog"); };

  function openAdminTab(next: AdminTab, preset: AdminPreset = {}) {
    setAdminTab(next);
    setAdminPreset((p) => ({ preset, key: p.key + 1 }));
    setAdminThread(null);
    setAdminPage(null);
    scrollTop();
  }

  function addToCart(book: StoreBook) {
    if (!inStock(book)) return void toast.error("Bu kitob hozir tugagan.");
    if (cart.qtyOf(book.id) >= cart.limitOf(book.id)) return void toast.error("Omborda boshqa nusxa qolmadi.");
    cart.add(book.id);
    toast.success(`«${book.title}» savatga qo‘shildi`, { action: { label: "Savat", onClick: () => push({ name: "cart" }) } });
  }

  function toggleSave(bookId: string, saved: boolean, notify?: boolean) {
    if (!signedIn) return needLogin();
    wishlist.toggle(bookId, saved, notify)
      .then(() => toast.success(!saved ? "Javonimdan olindi" : notify ? "Kitob kelganda xabar beramiz" : "Javonimga saqlandi"))
      .catch((e: Error) => toast.error(e.message));
  }

  const ask = (book: StoreBook | null) => (signedIn
    ? push({ name: "chat", orderId: null, shopId: book?.shopId, shopName: book?.shopName, book: book ? { id: book.id, title: book.title } : null })
    : needLogin());
  const openInboxItem = (item: StoreInboxItem) => push({ name: "chat", orderId: item.kind === "order" && item.order ? item.order.id : null, shopId: item.shopId, shopName: item.shopName });
  const openShop = (shop: Pick<ShopSummary, "slug">) => push({ name: "shop", slug: shop.slug });
  const openShopById = (shopId: string) => {
    const shop = shops.find((s) => s.id === shopId);
    if (shop) openShop(shop);
  };
  /** «Do‘konim → Boshqarish»: shu do'kon tanlanadi va xodim ko'rinishi ochiladi. */
  const manageShop = (shop: MyShop) => {
    setAdminShop(shop.id);
    setMode("admin");
    openAdminTab("panel");
  };

  function accountView(view: AccountView) {
    if (view === "shelf") return goTab("shelf");
    if (view === "cart") return push({ name: "cart" });
    if (view === "inbox") return push({ name: "inbox" });
    if (view === "orders") return push({ name: "orders" });
    if (view === "reviews") return push({ name: "reviews" });
    if (view === "settings") return push({ name: "settings" });
    if (view === "my-shops") return push({ name: "my-shops" });
    if (view === "admin-center") return onAdminCenter();
    push({ name: "ai" });
  }

  const unread = inbox?.unread ?? 0;

  // ── Market bannerlari ──
  const { banners, ready: bannersReady } = useBanners();
  const showShopSlug = useCallback((slug: string) => { setStack((s) => [...s, { name: "shop", slug }]); scrollTop(); }, []);
  const showMyShops = useCallback(() => { setStack((s) => [...s, { name: "my-shops" }]); scrollTop(); }, []);
  const showSale = useCallback(() => { setCatalogPreset((p) => ({ preset: { sale: true }, key: p.key + 1 })); scrollTop(); }, []);
  const showNew = useCallback(() => { setCatalogPreset((p) => ({ preset: { sort: "new" }, key: p.key + 1 })); scrollTop(); }, []);
  const showBook = useCallback((id: string) => { setStack((s) => [...s, { name: "book", id }]); scrollTop(); }, []);
  const showShops = useCallback(() => { setStack((s) => [...s, { name: "shops" }]); scrollTop(); }, []);
  const slides = useMarketSlides(banners, store.items, { onShopSlug: showShopSlug, onOpenShop: showMyShops, onSale: showSale, onNew: showNew, onBook: showBook, onShops: showShops });

  // ── Savat tavsiyalari: faqat sotuvda borlari, mashhurlari birinchi ──
  const suggestions = useMemo(() => store.items.filter(inStock).sort((a, b) => b.reviews - a.reviews || b.rating - a.rating), [store.items]);
  const shelfBooks = useMemo(() => suggestions.filter((b) => wishlist.items.some((i) => i.bookId === b.id)), [suggestions, wishlist.items]);

  function buyerScreen(): ReactNode {
    if (top) {
      switch (top.name) {
        case "book": {
          const book = store.items.find((b) => b.id === top.id);
          if (!book) return store.loading ? <Loading /> : <><TopBar onBack={pop} title="Kitob" /><Empty icon={BookOpen} title="Kitob topilmadi" text="Sotuvdan olingan bo‘lishi mumkin." /></>;
          const item = wishlist.items.find((i) => i.bookId === book.id);
          return (
            <StoreBookPage
              key={book.id}
              book={book}
              related={store.items}
              saved={Boolean(item)}
              notify={Boolean(item?.notify)}
              inCart={cart.qtyOf(book.id)}
              onBack={pop}
              onOpen={openBook}
              onAdd={addToCart}
              onCart={() => push({ name: "cart" })}
              onToggleSave={(saved, notify) => toggleSave(book.id, saved, notify)}
              onNeedLogin={needLogin}
              onAsk={() => ask(book)}
              onEdit={me?.can.books && book.shopId === adminShop ? () => setEditingBook(book.id) : undefined}
              onShop={() => openShopById(book.shopId)}
              onMarket={() => openCatalog({})}
            />
          );
        }
        case "cart":
          return <CartScreen cart={cart} onBack={pop} onCheckout={(shopId) => push({ name: "checkout", shopId })} onOpen={openBook} onCatalog={() => openCatalog({})} onShop={openShopById} onAdd={addToCart} onShelf={() => goTab("shelf")} suggestions={suggestions} shelf={shelfBooks} />;
        case "checkout":
          return (
            <CheckoutScreen
              cart={cart}
              shopId={top.shopId ?? null}
              signedIn={signedIn}
              defaultName={viewer?.name ?? ""}
              onLogin={needLogin}
              onBack={pop}
              onPlaced={(order) => { reloadOrders(); setStack([{ name: "placed", order }]); scrollTop(); }}
            />
          );
        case "placed":
          return <PlacedScreen order={top.order} onChat={() => replace({ name: "chat", orderId: top.order.id })} onOrders={() => { setTab("account"); setStack([{ name: "orders" }]); }} />;
        case "orders":
          return <OrdersScreen orders={signedIn ? orders : []} signedIn={signedIn} onBack={pop} onOpen={(o) => push({ name: "order", id: o.id })} onLogin={needLogin} onCatalog={() => openCatalog({})} />;
        case "order": {
          const order = orders?.find((o) => o.id === top.id);
          if (!order) return orders === null ? <Loading /> : <><TopBar onBack={pop} title="Buyurtma" /><Empty icon={Package} title="Buyurtma topilmadi" /></>;
          return <OrderScreen order={order} books={store.items} onBack={pop} onChat={() => push({ name: "chat", orderId: order.id })} onOpenBook={openBook} onChanged={() => reloadOrders()} />;
        }
        case "reviews":
          return <ReviewsScreen books={store.items} signedIn={signedIn} onBack={pop} onOpen={openBook} onLogin={needLogin} />;
        case "settings":
          return <SettingsScreen signedIn={signedIn} onBack={pop} onLogin={needLogin} />;
        case "inbox":
          return signedIn
            ? <StoreMessages inbox={inbox} settings={settings} onBack={pop} onOpen={openInboxItem} onAi={() => push({ name: "ai" })} />
            : <><TopBar onBack={pop} title="Xabarlar" /><Empty icon={MessageCircle} title="Kirish kerak" text="Operator bilan yozishish faqat ro‘yxatdan o‘tganlar uchun." action={<button type="button" className="sd-btn is-primary" onClick={needLogin}>Kirish</button>} /></>;
        case "chat":
          if (!signedIn) return <><TopBar onBack={pop} title="Chat" /><Empty icon={MessageCircle} title="Kirish kerak" action={<button type="button" className="sd-btn is-primary" onClick={needLogin}>Kirish</button>} /></>;
          return (
            <div className="sd-thread">
              <TopBar
                onBack={pop}
                title={top.orderId ? "Buyurtma chati" : top.shopName || "Bir Ilm do‘koni"}
                sub={[top.orderId ? `№ ${top.orderId}` : "", settings ? (settings.open ? "Operator onlayn" : `Operator ${settings.workStart}–${settings.workEnd} da`) : ""].filter(Boolean).join(" · ") || undefined}
              />
              <StoreChatThread
                key={`${top.orderId ?? `general:${top.shopId ?? MAIN_SHOP_ID}`}-${top.book?.id ?? ""}`}
                side="user"
                orderId={top.orderId}
                shopId={top.orderId ? null : top.shopId ?? null}
                book={top.book}
                onNeedLogin={needLogin}
                empty={top.orderId ? "Buyurtma bo‘yicha savolingizni yozing." : "Savolingizni yozing — operator javob beradi."}
              />
            </div>
          );
        case "shops":
          return <ShopsScreen shops={shops} loading={shopsLoading} onBack={pop} onShop={openShop} onMine={() => push({ name: "my-shops" })} />;
        case "shop":
          return (
            <ShopScreen
              key={top.slug}
              slug={top.slug}
              books={store.items}
              onBack={pop}
              onOpen={openBook}
              onAdd={addToCart}
              signedIn={signedIn}
              onLogin={needLogin}
              onChat={(shop) => (signedIn ? push({ name: "chat", orderId: null, shopId: shop.id, shopName: shop.name }) : needLogin())}
            />
          );
        case "my-shops":
          return (
            <MyShopsScreen
              me={me}
              signedIn={signedIn}
              onLogin={needLogin}
              onBack={pop}
              onManage={manageShop}
              onOpenShop={(slug) => push({ name: "shop", slug })}
              onChanged={() => { setMeNonce((n) => n + 1); reloadShops(); }}
            />
          );
        case "ai":
          return <StoreAi onNeedLogin={needLogin} onBack={pop} onHandoff={() => replace({ name: "chat", orderId: null })} />;
      }
    }
    switch (tab) {
      case "home":
        return (
          <ShopHome
            books={store.items}
            shops={shops}
            loading={store.loading}
            error={store.error}
            onRetry={store.reload}
            onOpen={openBook}
            onAdd={addToCart}
            onShops={() => push({ name: "shops" })}
            onShop={openShop}
            onShelf={() => goTab("shelf")}
            unread={unread}
            onMessages={() => push({ name: "inbox" })}
            onCatalog={openCatalog}
            onAi={() => push({ name: "ai" })}
          />
        );
      case "catalog":
        return <Catalog key={catalogPreset.key} books={store.items} loading={store.loading || !bannersReady} slides={bannersReady && store.items.length ? slides : []} onOpen={openBook} onAdd={addToCart} preset={catalogPreset.preset} />;
      case "shelf":
        return <Shelf onBack={() => goTab("account")} books={store.items} onOpen={openBook} onAdd={addToCart} items={wishlist.items} signedIn={signedIn} onLogin={needLogin} onToggle={toggleSave} onCatalog={() => openCatalog({})} />;
      case "account":
        return (
          <AccountHome
            viewer={viewer}
            me={me}
            attention={attention}
            cartCount={cart.count}
            shelfCount={wishlist.items.length}
            orders={signedIn ? orders : []}
            unread={unread}
            birIlmAdmin={birIlmAdmin}
            onView={accountView}
            onAdmin={() => { setMode("admin"); openAdminTab("panel"); }}
            onLogin={needLogin}
          />
        );
    }
  }

  function adminScreen(): ReactNode {
    if (!me || !viewer) return <Loading />;
    return (
      <div key={adminShop}>
        <ShopSwitcher me={me} current={adminShop} onChange={(shopId) => { setAdminShop(shopId); setAdminThread(null); setAdminPage(null); }} />
        {adminContent(me, viewer.userId)}
      </div>
    );
  }

  function adminContent(me: StoreMe, myId: string): ReactNode {
    if (adminPage === "stats") return <><TopBar onBack={() => { setAdminPage(null); scrollTop(); }} title="Statistika" sub={me.shops.find((s) => s.id === adminShop)?.name} /><StoreStats key={adminShop} /></>;
    if (adminPage === "settings") return <AdminSettings me={me} myId={myId} onBack={() => { setAdminPage(null); scrollTop(); }} />;
    if (adminThread) return <AdminThread key={`${adminThread.userId}-${adminThread.orderId ?? ""}`} thread={adminThread} myId={myId} onBack={() => { setAdminThread(null); scrollTop(); }} />;
    const open = (thread: AdminThreadRef) => { setAdminThread(thread); scrollTop(); };
    switch (adminTab) {
      case "panel": return <AdminDashboard onTab={openAdminTab} onSettings={() => { setAdminPage("settings"); scrollTop(); }} onStats={() => { setAdminPage("stats"); scrollTop(); }} />;
      case "orders": return <AdminOrders key={adminPreset.key} initial={adminPreset.preset.orders} onOpen={open} />;
      case "chat": return <AdminInboxScreen key={adminPreset.key} initial={adminPreset.preset.chat} onOpen={open} />;
      case "books": return <AdminBooks key={adminPreset.key} me={me} initial={adminPreset.preset.books} />;
    }
  }

  const tabItem = (id: BuyerTab, label: string, icon: DockItem["icon"], badge?: number): DockItem => ({
    id, label, icon, badge, active: tab === id && !top, onClick: () => goTab(id),
  });
  const adminItem = (id: AdminTab, label: string, icon: DockItem["icon"], badge?: number): DockItem => ({
    id, label, icon, badge, active: adminTab === id && !adminThread && !adminPage, onClick: () => openAdminTab(id),
  });
  // Pastki yozish maydoni bor ekranlarda (chat, AI) telefonda dock yashiriladi.
  const composer = admin ? Boolean(adminThread) : top?.name === "chat" || top?.name === "ai";

  return (
    <div className="sd" data-mode={admin ? "admin" : "buyer"} data-composer={composer || undefined}>
      {admin ? (
        <Dock
          mode="store"
          label="Do‘kon boshqaruvi bo‘limlari"
          left={[adminItem("panel", "Panel", BarChart3), adminItem("orders", "Buyurtmalar", Package, attention.orders)]}
          right={[adminItem("chat", "Chat", MessageCircle, attention.chats + attention.receipts), ...(me?.can.books ? [adminItem("books", "Kitoblar", BookOpen)] : [])]}
          center={{ label: "Do‘kon", ariaLabel: "Xaridor ko‘rinishiga qaytish", icon: Store, onClick: () => { setMode("buyer"); scrollTop(); } }}
        />
      ) : (
        <Dock
          mode="store"
          label="Book Store bo‘limlari"
          extra={tab === "catalog" && !top ? undefined : (
            <button type="button" className="sd-search is-button" onClick={() => openCatalog({ focus: true })}><Search size={18} aria-hidden="true" /><span>Kitob, muallif yoki do‘kon…</span></button>
          )}
          left={[tabItem("home", "Bosh sahifa", Home), { ...tabItem("catalog", "Market", LayoutGrid), onClick: () => openCatalog({}) }]}
          right={[
            { id: "cart", label: "Savat", icon: ShoppingBasket, badge: cart.count, active: top?.name === "cart", onClick: () => (top?.name === "cart" ? undefined : push({ name: "cart" })) },
            { ...tabItem("account", "Hisobim", UserRound, unread + attention.total), active: (tab === "account" || tab === "shelf") && !top },
          ]}
          center={{ label: "Bir Ilm", ariaLabel: "Bir Ilm bosh sahifasiga qaytish", icon: "brand", onClick: onBack }}
        />
      )}
      <main className="sd-page">{roleLoading ? <Loading /> : admin ? adminScreen() : buyerScreen()}</main>

      {editingBook && me?.can.books && <StoreBookEditor id={editingBook} onClose={() => { setEditingBook(null); store.reload(); }} />}
      {viewer && <LoginDialog viewer={viewer} open={loginOpen} onOpenChange={setLoginOpen} />}
    </div>
  );
}

/** Kitob sahifasidan tahrirlash (kitob tahrirlash huquqi bor xodim). Mahsulot ro'yxati yuklangach ochiladi. */
function StoreBookEditor({ id, onClose }: { id: string; onClose: () => void }) {
  const catalog = useStoreCatalog();
  const book = catalog.items.find((b) => b.id === id) ?? null;
  if (!book) return null;
  return <BookEditor kind="store" open book={book} onClose={() => { notifyCatalogChanged(); onClose(); }} />;
}
