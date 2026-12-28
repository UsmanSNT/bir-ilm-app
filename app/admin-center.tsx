"use client";

/**
 * «Admin boshqaruvi»: Bir Ilm adminining yagona boshqaruv sahifasi. Tepada uchta soha — Market (umumiy), Bir Ilm,
 * Bir Ilm do'koni; ostida shu sohaning bo'limlari. Boshqa joylardagi admin havolalari ham shu yerga olib keladi.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  BarChart3, BookOpen, Flag, Globe, Images, Info, LayoutDashboard, ListChecks, MessageCircle, Package, Settings, ShieldAlert, ShieldCheck, Store, TrendingUp, Users,
  type LucideIcon,
} from "lucide-react";
import { fetchAdminOverview } from "@/lib/api/admin-center-client";
import { setAdminShop, useAdminShop } from "@/lib/api/admin-shop";
import { fetchSecurity, useViewer } from "@/lib/api/roles-client";
import { fetchAllShops, useStoreAttention, useStoreMe } from "@/lib/api/store-client";
import { MAIN_SHOP_ID, type AdminOverview as Overview, type AdminShop, type SecurityOverview } from "@/shared/contract";
import AboutSettings from "./about-settings";
import AdminAppeals from "./admin-appeals";
import { errorText } from "./admin-kit";
import AdminMarket from "./admin-market";
import AdminOverview from "./admin-overview";
import AdminQuizzes from "./admin-quizzes";
import AdminSecurity from "./admin-security";
import AdminShops from "./admin-shops";
import AdminSite from "./admin-site";
import AdminUsers from "./admin-users";
import AdminVisits from "./admin-visits";
import { useInnerHeader } from "./inner-header";
import { AdminBooks, AdminDashboard, AdminInboxScreen, AdminOrders, AdminThread, type AdminPreset, type AdminThreadRef } from "./store-admin";
import AdminSettings from "./store-admin-settings";
import { TopBar } from "./store-kit";
import StoreStats from "./store-stats";

const PAGES = {
  market: [
    { id: "overview", label: "Umumiy", icon: LayoutDashboard },
    { id: "shops", label: "Do‘konlar", icon: Store },
    { id: "slides", label: "Market rasmlari", icon: Images },
    { id: "shop-appeals", label: "Shikoyatlar", icon: Flag },
  ],
  site: [
    { id: "users", label: "Foydalanuvchi va moderatorlar", icon: Users },
    { id: "site-appeals", label: "Murojaatlar", icon: Flag },
    { id: "visits", label: "Tashriflar", icon: BarChart3 },
    { id: "security", label: "Xavfsizlik", icon: ShieldAlert },
    { id: "quizzes", label: "Viktorinalar", icon: ListChecks },
    { id: "about", label: "Biz haqimizda, jamoa", icon: Info },
    { id: "links", label: "Havolalar va donat", icon: Globe },
  ],
  store: [
    { id: "stats", label: "Statistika", icon: TrendingUp },
    { id: "panel", label: "Panel", icon: LayoutDashboard },
    { id: "orders", label: "Buyurtmalar", icon: Package },
    { id: "chat", label: "Chat", icon: MessageCircle },
    { id: "books", label: "Kitoblar", icon: BookOpen },
    { id: "settings", label: "Sozlamalar", icon: Settings },
  ],
} as const satisfies Record<string, readonly { id: string; label: string; icon: LucideIcon }[]>;

type Scope = keyof typeof PAGES;
export type AdminPage = (typeof PAGES)[Scope][number]["id"];
type OpenPage = (page: AdminPage, preset?: AdminPreset) => void;
type StorePage = (typeof PAGES)["store"][number]["id"];
const SCOPES: readonly { id: Scope; label: string; sub: string }[] = [
  { id: "market", label: "Market", sub: "umumiy" },
  { id: "site", label: "Bir Ilm", sub: "sayt" },
  { id: "store", label: "Bir Ilm do‘koni", sub: "savdo" },
];
const scopeOf = (page: AdminPage): Scope => SCOPES.find(({ id }) => PAGES[id].some((p) => p.id === page))?.id ?? "market";
/** Havola yoki xotiradagi nom → bo'lim; noma'lumi — market umumiy ko'rinishi. */
export const toAdminPage = (value: unknown): AdminPage =>
  SCOPES.flatMap(({ id }) => [...PAGES[id]]).find((p) => p.id === value)?.id ?? "overview";

export default function AdminCenter({ page, onPage, onBack, onOpenPost }: { page: AdminPage; onPage: (page: AdminPage) => void; onBack: () => void; onOpenPost: (postId: string) => void }) {
  const viewer = useViewer();
  useInnerHeader({ title: "Admin boshqaruvi", onBack });
  if (!viewer) return <p className="admin-empty" role="status">Yuklanmoqda…</p>;
  if (viewer.role !== "admin") return <div className="p-empty"><ShieldCheck /><h2>Ruxsat yo‘q</h2><p>Bu sahifa faqat Bir Ilm admini uchun.</p></div>;
  return <Center selfId={viewer.userId} page={page} onPage={onPage} onOpenPost={onOpenPost} />;
}

function Center({ selfId, page, onPage, onOpenPost }: { selfId: string; page: AdminPage; onPage: (page: AdminPage) => void; onOpenPost: (postId: string) => void }) {
  const [counts, setCounts] = useState<Overview["counts"] | null>(null);
  const loadCounts = useCallback(() => {
    fetchAdminOverview("week").then((data) => setCounts(data.counts)).catch(() => undefined);
  }, []);
  // Bo'lim almashganda sonlar yangilanadi (boshqa joyda ko'rib chiqilgan bo'lishi mumkin).
  useEffect(loadCounts, [loadCounts, page]);

  // Do'kon sohasi doim asosiy do'kon bilan ishlaydi; boshqa do'konlar Market bo'limida va o'z panelida.
  const scope = scopeOf(page);
  const adminShop = useAdminShop();
  useEffect(() => { if (scope === "store") setAdminShop(MAIN_SHOP_ID); }, [scope]);
  const attention = useStoreAttention(scope === "store" && adminShop === MAIN_SHOP_ID);

  // Telefonda bo'limlar qatori suriladi: ochiq bo'lim doim ko'rinib tursin.
  const pagesNav = useRef<HTMLElement>(null);
  useEffect(() => { pagesNav.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [page]);

  const badges: Partial<Record<AdminPage, number>> = {
    shops: counts?.pendingShops,
    "shop-appeals": counts?.shopAppeals,
    "site-appeals": counts ? counts.siteAppeals + counts.reportedPosts : undefined,
    security: counts?.security,
    orders: attention.orders,
    chat: attention.chats + attention.receipts,
  };
  const badge = (value: number | undefined) => (value ? <b aria-label={`${value} ta yangi`}>{value > 99 ? "99+" : value}</b> : null);
  // Panel tugmasi boshqa bo'limni filtr bilan ochadi (masalan, «Kam qolgan» → Kitoblar).
  const [preset, setPreset] = useState<AdminPreset>({});
  const open: OpenPage = (next, filter = {}) => { setPreset(filter); onPage(next); window.scrollTo({ top: 0 }); };

  return (
    <div className="ac">
      <nav className="ac-scopes" aria-label="Boshqaruv sohasi">
        {SCOPES.map(({ id, label, sub }) => (
          <button key={id} type="button" aria-current={scope === id ? "true" : undefined} onClick={() => { if (scope !== id) open(PAGES[id][0].id); }}>
            <strong>{label}</strong><small>{sub}</small>
            {badge(PAGES[id].reduce((sum, p) => sum + (badges[p.id] ?? 0), 0))}
          </button>
        ))}
      </nav>
      <nav className="ac-pages" aria-label="Bo‘limlar" ref={pagesNav}>
        {PAGES[scope].map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-current={page === id ? "page" : undefined} onClick={() => open(id)}>
            <Icon size={17} aria-hidden="true" /><span>{label}</span>{badge(badges[id])}
          </button>
        ))}
      </nav>
      <div className="ac-body" key={page}>
        <Page page={page} preset={preset} selfId={selfId} onPage={open} onChanged={loadCounts} onOpenPost={onOpenPost} />
      </div>
    </div>
  );
}

function Page({ page, preset, selfId, onPage, onChanged, onOpenPost }: { page: AdminPage; preset: AdminPreset; selfId: string; onPage: OpenPage; onChanged: () => void; onOpenPost: (postId: string) => void }): ReactNode {
  const panel = (content: ReactNode) => <div className="admin-panel">{content}</div>;
  switch (page) {
    case "overview": return <AdminOverview onOpen={onPage} />;
    case "shops": return panel(<Shops onChanged={onChanged} />);
    case "slides": return <div className="sd is-embedded"><AdminMarket /></div>;
    case "shop-appeals": return <AdminAppeals scope="shop" onChanged={onChanged} onOpenPost={onOpenPost} />;
    case "users": return panel(<AdminUsers selfId={selfId} />);
    case "site-appeals": return <AdminAppeals scope="site" onChanged={onChanged} onOpenPost={onOpenPost} />;
    case "visits": return panel(<AdminVisits />);
    case "security": return panel(<Security onChanged={onChanged} />);
    case "quizzes": return <AdminQuizzes />;
    case "about": return <AboutSettings onClose={() => onPage("users")} />;
    case "links": return panel(<AdminSite />);
    default: return <MainStore page={page} preset={preset} myId={selfId} onPage={onPage} />;
  }
}

function Shops({ onChanged }: { onChanged: () => void }) {
  const [shops, setShops] = useState<AdminShop[] | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => { fetchAllShops().then(setShops).catch((e: unknown) => setError(errorText(e))); }, []);
  return <AdminShops shops={shops} error={error} onChange={(list) => { setShops(list); onChanged(); }} />;
}

function Security({ onChanged }: { onChanged: () => void }) {
  const [data, setData] = useState<SecurityOverview | null>(null);
  const [error, setError] = useState<string>();
  const load = useCallback(() => {
    fetchSecurity().then((next) => { setData(next); setError(undefined); }).catch((e: unknown) => setError(errorText(e)));
  }, []);
  useEffect(load, [load]);
  return <AdminSecurity data={data} error={error} onChange={(next) => { setData(next); onChanged(); }} onReload={load} />;
}

/** Bir Ilm do'koni: do'kon panelining o'sha ekranlari, faqat shu sahifa ichida. */
function MainStore({ page, preset, myId, onPage }: { page: StorePage; preset: AdminPreset; myId: string; onPage: OpenPage }) {
  const ready = useAdminShop() === MAIN_SHOP_ID;
  const me = useStoreMe(ready, MAIN_SHOP_ID);
  const [thread, setThread] = useState<AdminThreadRef | null>(null);
  const open = (ref: AdminThreadRef) => { setThread(ref); window.scrollTo({ top: 0 }); };

  // Statistikani Bir Ilm admini do'konda roli bo'lmasa ham ko'radi.
  if (page === "stats") return <StoreStats shopId={MAIN_SHOP_ID} />;
  if (!ready || !me) return <p className="admin-empty" role="status">Yuklanmoqda…</p>;
  if (!me.role) return <div className="p-empty"><Store /><h2>Bu do‘konda xodim emassiz</h2><p>Buyurtma, chat, kitob va sozlamalarni do‘kon xodimlari boshqaradi. Do‘kon egasi sizni «Do‘kon sozlamalari → Xodimlar» bo‘limida qo‘shishi kerak.</p></div>;
  const content = () => {
    if (thread) return <AdminThread key={`${thread.userId}-${thread.orderId ?? ""}`} thread={thread} myId={myId} onBack={() => setThread(null)} />;
    switch (page) {
      case "panel": return <AdminDashboard onTab={onPage} onSettings={() => onPage("settings")} onStats={() => onPage("stats")} />;
      case "orders": return <AdminOrders initial={preset.orders} onOpen={open} />;
      case "chat": return <AdminInboxScreen initial={preset.chat} onOpen={open} />;
      case "books": return me.can.books ? <AdminBooks me={me} initial={preset.books} /> : <TopBar title="Kitoblarni menejer va egasi boshqaradi" />;
      case "settings": return <AdminSettings me={me} myId={myId} onBack={() => onPage("panel")} />;
    }
  };
  return <div className="sd is-embedded" data-thread={thread ? true : undefined}>{content()}</div>;
}
