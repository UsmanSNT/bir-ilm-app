"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  Bell,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  Headphones,
  Home,
  Landmark,
  Pencil,
  Share2,
  Store,
  Users,
  UserRound,
} from "lucide-react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import Dock from "./dock";
import BookStore, { storeEntryOf, type StoreEntry, type StoreRoute } from "./book-store";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast, Toaster } from "sonner";
import ListenLink, { audioLinkOf } from "./listen-link";
import LiveSession from "./live-session";
import { requestTalk, requestedTalk } from "./talk-invite";
import { pendingTelegramLogin } from "@/lib/api/telegram-login";
import ReadingDashboard, { type PostFocus } from "./reading-dashboard";
import SocialLinks from "./social-links";
import BookDiscovery from "./book-discovery";
import FocusTimer, { PomodoroButton } from "./focus-timer";
import MobileScreens, { markAnnouncementsRead, useAnnouncements, useUnreadAnnouncements } from "./mobile-screens";
import NotificationCenter from "./notification-center";
import MobileLibrary from "./mobile-library";
import EbookReader from "./ebook-reader";
import EbookSourceNote from "./ebook-source";
import ProfileScreens from "./profile-screens";
import { LoginDialog } from "./login-dialog";
import About from "./about";
import AdminCenter, { toAdminPage, type AdminPage } from "./admin-center";
import { InnerHeaderProvider, useInnerHeader, useInnerHeaderHost, type InnerHeader } from "./inner-header";
import { nextSessionAfter } from "@/shared/journey";
import { GUEST_NAME, IDENTITY_KEY, LEGACY_STATE_KEY, STATE_KEY } from "@/lib/local-profile";
import { requestAudio } from "./library-store";
import { type CommunityComment, type LeaderboardMember } from "./app-data";
import { LOGIN_UNREGISTERED, RESET_TOKEN_PATTERN, type Book } from "@/shared/contract";
import { ResetPasswordForm } from "./password-auth";
import { TwoFactorDialog } from "./two-factor";
import { useCatalog } from "@/lib/api/books-client";
import { useViewer } from "@/lib/api/roles-client";
import { useTrackSection } from "@/lib/api/visits-client";
import { markNotificationsRead, refreshNotifications, useNotifications } from "@/lib/api/notifications-client";
import { absoluteUrl } from "@/lib/api/config";
import { ExitGuard } from "./exit-guard";
import { readNav, toMainTab, writeNav } from "./nav-memory";
import { APP_LINK_EVENT, appLinkPath, takeAboutLink, takeAppOffer, takeTalkLink, type AppLink } from "@/lib/app-link";


type State = {
  name: string;
  page: number;
  total: number;
  shelf: string[];
  comments: CommunityComment[];
  note: string;
  reading: boolean;
  talk: boolean;
  onboarded: boolean;
  streak: number;
  activeDays: number;
  lastActiveDate: string;
};


type AppStatePayload = {
  type?: "comment" | "progress" | "profile" | "note";
  text?: string;
  page?: number;
  total?: number;
  note?: string;
};

/** Oxirgi ma'lum bo'lgan sessiya; mehmon cookie'si almashganini aniqlash uchun. */
/** «Muhim fikr» serverga shu kechikishdan keyin yuboriladi (har tugmachada emas). */
const NOTE_SYNC_DELAY_MS = 1500;

type StoredIdentity = { userId?: unknown; signedIn?: unknown } | null;

function readStoredIdentity(): StoredIdentity {
  try {
    return JSON.parse(localStorage.getItem(IDENTITY_KEY) ?? "null") as StoredIdentity;
  } catch {
    return null;
  }
}

/**
 * Oldingi sessiya bilan solishtiradi va joriysini saqlaydi.
 * `guestChanged` — mehmon sessiyasi almashgan (cookie tozalangan yoki boshqa qurilma), ikkala holat ham mehmon.
 * `signedOut` — oldin hisobga kirilgan edi, endi yo'q (chiqish yoki sessiya muddati tugagan).
 */
function identityTransition(viewer: { userId: string; signedIn: boolean }): { guestChanged: boolean; signedOut: boolean } {
  const previous = readStoredIdentity();
  try {
    localStorage.setItem(IDENTITY_KEY, JSON.stringify({ userId: viewer.userId, signedIn: viewer.signedIn }));
  } catch {
    return { guestChanged: false, signedOut: false };
  }
  return {
    guestChanged:
      typeof previous?.userId === "string" && previous.userId !== viewer.userId && previous.signedIn === false && !viewer.signedIn,
    signedOut: previous?.signedIn === true && !viewer.signedIn,
  };
}

// Pastki menyu: Bosh sahifa · Gurung · [Do'kon] · Javon · Biz haqimizda.
// «Suhbat» menyudan chiqdi: u bosh sahifadagi «Shanba suhbati» kartasidan ochiladi (go("talks")).
const nav = [
  ["home", "Bosh sahifa", Home],
  ["community", "Gurung", Users],
  ["shelf", "Javon", BookOpen],
  ["about", "Biz haqimizda", Landmark],
  ["profile", "Profil", UserRound],
] as const;

const initial: State = {
  name: "Kitobxon",
  page: 0,
  total: 320,
  shelf: [],
  note: "",
  reading: false,
  talk: false,
  onboarded: true, // Kirishda ism so‘ralmaydi: ism hisobdan (Google/Telegram) yoki profildan olinadi.
  comments: [],
  streak: 0,
  activeDays: 0,
  lastActiveDate: "",
};

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayKey() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.toISOString().slice(0, 10);
}

function normalizeSavedState(
  saved: (Partial<State> & { shelf?: unknown[] }) | null,
) {
  if (!saved) return initial;

  const shelf = Array.isArray(saved.shelf)
    ? saved.shelf
        .map((item) => {
          // Faqat serverdagi kitoblar (book_...) qoladi — eski namuna kitob IDlari tashlanadi.
          if (typeof item === "string" && item.startsWith("book_")) return item;
          return null;
        })
        .filter((item): item is string => Boolean(item))
    : initial.shelf;

  return {
    ...initial,
    ...saved,
    shelf,
    comments: Array.isArray(saved.comments) ? saved.comments : initial.comments,
  };
}

function getInitialState() {
  if (typeof window === "undefined") return initial;

  try {
    const raw =
      window.localStorage.getItem(STATE_KEY) ??
      window.localStorage.getItem(LEGACY_STATE_KEY);
    return normalizeSavedState(raw ? JSON.parse(raw) : null);
  } catch {
    return initial;
  }
}


/** Streak oxirgi faollik bugun yoki kecha bo'lgandagina davom etadi; aks holda u uzilgan (0). */
function currentStreak({ streak, lastActiveDate }: Pick<State, "streak" | "lastActiveDate">) {
  return lastActiveDate === todayKey() || lastActiveDate === yesterdayKey() ? streak : 0;
}

/** Logo: `onHome` berilsa, logo va nom bosilganda bosh sahifaga qaytadi. */
function Brand({ onHome }: { onHome?: () => void }) {
  // Asl fayl to'g'ridan-to'g'ri: optimizator 128px/q75 ga qayta siqib, mayda barglarni xiralashtirardi.
  const content = (
    <>
      <span className="brand-mark"><Image src="/assets/bir-ilm-mark.webp" alt="" width={52} height={52} priority unoptimized /></span>
      <span className="brand-text">
        <span className="wordmark">Bir Ilm</span>
        <span className="brand-tag">Sinang · qo‘llang · ulashing</span>
      </span>
    </>
  );
  return onHome
    ? <button type="button" className="brand brand-home" onClick={onHome} aria-label="Bir Ilm — bosh sahifa">{content}</button>
    : <div className="brand">{content}</div>;
}

function InnerActions({ header: { action, onShare } }: { header: InnerHeader }) {
  if (!action && !onShare) return null;
  return (
    <div className="inner-actions">
      {onShare && <button type="button" className="inner-share" aria-label="Ulashish" title="Ulashish" onClick={onShare}><Share2 size={18} aria-hidden="true" /></button>}
      {action && <InnerAction action={action} />}
    </div>
  );
}

function InnerAction({ action }: { action: NonNullable<InnerHeader["action"]> }) {
  return (
    <button type="button" className={`inner-action is-${action.tone ?? "soft"}`} disabled={action.disabled} onClick={action.onClick}>
      {action.tone !== "primary" && <Pencil size={16} aria-hidden="true" />}
      {action.label}
    </button>
  );
}

/** Ichki sahifa navbari (telefonda): «Orqaga», sarlavha va bitta amal. */
function InnerBar({ header }: { header: InnerHeader }) {
  return (
    <div className="inner-bar">
      <button type="button" className="inner-back" aria-label="Orqaga" onClick={header.onBack}><ChevronLeft size={22} /></button>
      <h1 className="inner-title">{header.title}</h1>
      <InnerActions header={header} />
    </div>
  );
}

/**
 * Faollar doskasi: faqat serverdagi qatorlar (ball serverda hisoblanadi). Joriy foydalanuvchi
 * `viewerId` bo'yicha belgilanadi va ro'yxatda bir marta chiqadi (mehmon yoki hisobsiz — belgilanmaydi).
 */
/** «Faollar» sahifasining paneli: sahifa alohida komponent emas, shu bilan navbarga e'lon qilinadi. */
function LeadersHeader({ onBack }: { onBack: () => void }) {
  useInnerHeader({ title: "Faollar", onBack });
  return null;
}

function mergeLeaders(
  serverLeaders: LeaderboardMember[],
  me: LeaderboardMember | null,
  viewerId: string | null,
): Array<LeaderboardMember & { current?: boolean }> {
  const byId = new Map<string, LeaderboardMember>();
  for (const row of me ? [...serverLeaders, me] : serverLeaders) {
    if (!byId.has(row.id)) byId.set(row.id, row);
  }
  return [...byId.values()]
    .map((row) => ({ ...row, current: viewerId !== null && row.id === viewerId }))
    .sort((a, b) => b.score - a.score || b.streak - a.streak || b.pages - a.pages);
}

export default function App() {
  const [data, setData] = useState<State>(initial);
  const [ready, setReady] = useState(false);
  const viewer = useViewer();
  // Sessiya javobi kelguncha oxirgi ma'lum holat: kirgan foydalanuvchida ism miltillamaydi, mehmonda umuman chiqmaydi.
  const [cachedSignedIn, setCachedSignedIn] = useState(false);
  const signedIn = viewer ? viewer.signedIn : cachedSignedIn;
  const shownName = signedIn ? data.name || GUEST_NAME : GUEST_NAME;
  const [tab, setTab] = useState("home");
  // Bosh sahifadagi jonli suhbat bosilganda «Suhbatlar» ochilib, darhol o'sha xonaga kiriladi.
  // Ichki sahifadan («Biz haqimizda», «Faollar») «Orqaga» — qaysi bo'limdan ochilgan bo'lsa, o'shanga.
  const returnTab = useRef<Record<string, string>>({});
  // «Biz haqimizda» sozlamalari: ochiq bo'lsa — qayerdan ochilgani (boshqa bo'limdan bo'lsa, yopilganda o'shanga qaytiladi).
  const [adminPage, setAdminPage] = useState<AdminPage>("overview");
  const [profileEntry, setProfileEntry] = useState<{ screen?: "appeals" | "delete"; nonce: number }>({ nonce: 0 });
  const [aboutSettings, setAboutSettings] = useState(false);
  const inner = useInnerHeaderHost();
  const [now, setNow] = useState(0);
  const [session, setSession] = useState(0);
  const [modal, setModal] = useState("");
  // Mehmon profilni bossa — bo'sh «Shaxsiy sahifa» o'rniga darhol kirish oynasi (joriy bo'lim o'zgarmaydi).
  const [loginOpen, setLoginOpen] = useState(false);
  /** Google/Telegram «Kirish»dan notanish hisob bilan qaytdi: oyna ro'yxatdan o'tish yorlig'ida ochiladi. */
  const [registerNotice, setRegisterNotice] = useState("");
  // Yopilayotgan oyna turi: yopilish animatsiyasi (masalan, noma o'ralishi) tugaguncha uslub saqlanadi.
  const [closingModal, setClosingModal] = useState("");
  const dialogKind = modal || closingModal;
  // Bir Ilm'dan do'konning kerakli bo'limini ochish (masalan, «Xaridlarim»). Do'kon holati Bir Ilm'ga bog'liq emas.
  const [storeRoute, setStoreRoute] = useState<StoreRoute | undefined>(undefined);
  const openStoreAccount = (entry: StoreEntry) => {
    setModal("");
    setStoreRoute({ entry, nonce: (storeRoute?.nonce ?? 0) + 1 });
    setStore(true);
    window.scrollTo({ top: 0 });
  };
  // Book Store — alohida rejim; Bir Ilm qobig'i yashiriladi, lekin o'chirilmaydi (jonli suhbat uzilmasin).
  const [store, setStore] = useState(false);
  // Qayta yuklanganda turgan bo'limga qaytish (nav-memory.ts): tiklanmaguncha hech narsa yozilmaydi.
  const [navReady, setNavReady] = useState(false);
  useEffect(() => {
    if (navReady) writeNav(store ? { tab, store, adminPage } : { tab, store, adminPage, storeState: null });
  }, [tab, store, adminPage, navReady]);
  // Do'kon o'z bo'limlarini o'zi hisoblaydi (book-store.tsx).
  useTrackSection(navReady && !store ? toMainTab(tab) : null);
  // Zamonaviy dizayn faqat asosiy ilovaga tegishli: Book Store (va uning oynalari) eski ko'rinishida qoladi.
  useEffect(() => {
    document.documentElement.dataset.ui = store ? "naqsh" : "zamonaviy";
  }, [store]);
  const [selected, setSelected] = useState<Book | null>(null);
  const [reading, setReading] = useState<Book | null>(null);
  const [serverLeaders, setServerLeaders] = useState<LeaderboardMember[]>([]);
  const [serverMe, setServerMe] = useState<LeaderboardMember | null>(null);
  const announcements = useAnnouncements();
  const unreadAnnouncements = useUnreadAnnouncements(announcements);
  // Bildirishnoma bosilganda ochiladigan post (va izoh) — Gurung lentasi uni o'qish oynasida ochadi.
  const [focusPost, setFocusPost] = useState<PostFocus | null>(null);

  // Qo'ng'iroqcha ochilganda eng yangi holat olinadi. O'qilgan deb faqat bosilgan bildirishnoma belgilanadi.
  useEffect(() => {
    if (modal === "notifications") refreshNotifications();
  }, [modal]);

  const viewerId = viewer?.userId ?? null;
  const leaders = useMemo(
    () => mergeLeaders(serverLeaders, serverMe, viewerId),
    [serverLeaders, serverMe, viewerId],
  );
  const myRank = Math.max(1, leaders.findIndex((leader) => leader.current) + 1);
  const streak = currentStreak(data);

  const update = (patch: Partial<State>) =>
    setData((value) => ({ ...value, ...patch }));

  const touchActivity = () => {
    setData((value) => {
      const today = todayKey();
      const isNewDay = value.lastActiveDate !== today;
      return {
        ...value,
        lastActiveDate: today,
        activeDays: isNewDay ? value.activeDays + 1 : value.activeDays,
        streak: isNewDay
          ? value.lastActiveDate === yesterdayKey()
            ? value.streak + 1
            : 1
          : Math.max(1, value.streak),
      };
    });
  };

  /** Serverga holat yuboradi. Muvaffaqiyatli bo'lsa `true`; tarmoq yoki server xatosida `false`. */
  const postState = async (payload: AppStatePayload): Promise<boolean> => {
    try {
      const response = await fetch("/api/app-state", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // Ism yuborilmaydi: server uni sessiyadagi akkauntdan oladi (qurilmadagi ism mehmon yozuviga tushmasin).
        body: JSON.stringify(payload),
      });
      return response.ok;
    } catch {
      return false;
    }
  };

  // Yuborilmagan holat (progress, profile) turi bo'yicha bitta yozuv bo'lib saqlanadi: keyingisi eskisini almashtiradi.
  const failedSync = useRef(new Map<string, AppStatePayload>());
  const syncWarned = useRef(false);

  const syncState = async (payload: AppStatePayload) => {
    const key = payload.type ?? "state";
    if (await postState(payload)) {
      failedSync.current.delete(key);
      if (!failedSync.current.size) syncWarned.current = false;
      return;
    }
    failedSync.current.set(key, payload);
    if (!syncWarned.current) {
      syncWarned.current = true;
      toast.error("Internet bilan aloqa yo‘q. O‘zgarishlar aloqa tiklanganda saqlanadi.");
    }
  };

  // Yuborilmagan holatni qayta yuborish: internet tiklanganda va har daqiqada (yozuv qolsa).
  useEffect(() => {
    const flush = () => {
      for (const [key, payload] of [...failedSync.current]) {
        void postState(payload).then((ok) => {
          if (!ok) return;
          failedSync.current.delete(key);
          if (!failedSync.current.size) syncWarned.current = false;
        });
      }
    };
    const onOnline = () => {
      if (failedSync.current.size) flush();
    };
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => {
      if (failedSync.current.size) flush();
    }, 60_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
    };
  }, []);

  // «Muhim fikr» serverdagi oxirgi (yoki yuborilgan) qiymat. `null` — server javobi hali kelmagan:
  // bunda yuborish mumkin emas, aks holda mahalliy bo'sh qiymat serverdagi eslatmani o'chirib yuborardi.
  const serverNote = useRef<string | null>(null);
  const [noteReady, setNoteReady] = useState(false);

  useEffect(() => {
    if (!noteReady || data.note === serverNote.current) return;
    const timer = window.setTimeout(() => {
      serverNote.current = data.note;
      // syncState yuborilmagan bo'lsa, qayta urinish navbatiga tushadi.
      void syncState({ type: "note", note: data.note });
    }, NOTE_SYNC_DELAY_MS);
    return () => window.clearTimeout(timer);
    // Faqat eslatma matni yoki yuklanish holati o'zgarganda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.note, noteReady]);

  const go = (value: string) => {
    // "store:<bo'lim>" — Book Store bo'limi (xaridlar, xabarlar yoki xodim bo'limlari); qolgani — Bir Ilm yorliqlari.
    if (value.startsWith("store:")) {
      openStoreAccount(storeEntryOf(value.slice("store:".length)));
      return;
    }
    // "admin" yoki "admin:<bo'lim>" — yagona admin sahifasi; bo'lim aytilmasa — oxirgi ochilgani.
    if (value.startsWith("admin:")) {
      setAdminPage(toAdminPage(value.slice("admin:".length)));
      value = "admin";
    }
    // "profile:appeals" — profilning «Murojaat va shikoyat» ekrani (javob bildirishnomasidan).
    const appeals = value === "profile:appeals";
    if (appeals) value = "profile";
    setProfileEntry((prev) => (appeals ? { screen: "appeals", nonce: prev.nonce + 1 } : { nonce: prev.nonce }));
    // Mehmon uchun profil = kirish oynasi; joriy bo'lim saqlanadi.
    if (value === "profile" && viewer && !viewer.signedIn) {
      setLoginOpen(true);
      return;
    }
    if ((value === "about" || value === "leaders" || value === "admin") && tab !== value) returnTab.current[value] = tab;
    setAboutSettings(false);
    setTab(value);
    window.scrollTo({ top: 0 });
  };

  const back = (from: string) => go(returnTab.current[from] ?? "home");
  const showAboutSettings = (open: boolean) => {
    setAboutSettings(open);
    window.scrollTo({ top: 0 });
  };
  const innerHeader = inner.header;

  /** Bildirishnoma yoki Faollikdan: Gurungga o'tib, postni (va izohni) ochadi. */
  const openPost = (postId: string, replyId: string | null = null) => {
    setModal("");
    go("community");
    setFocusPost((prev) => ({ postId, replyId, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  /** «Suhbatlar»ga o'tib, aynan shu suhbatni ochadi (bosh sahifadagi jonli lenta va taklif havolasi). */
  const openTalk = (id: string) => {
    go("talks");
    requestTalk(id);
  };

  // Ilova ochiq turganda bosilgan havola (mobile/app-links.ts): post Gurungda, viktorina bosh sahifada ochiladi.
  const [homeKey, setHomeKey] = useState(0);
  const openAppLink = useRef<(link: AppLink) => void>(() => {});
  useEffect(() => {
    openAppLink.current = (link) => {
      setStore(false);
      if (link.kind === "post") {
        openPost(link.id);
        return;
      }
      if (link.kind === "about") {
        setModal("");
        go("about");
        return;
      }
      if (link.kind === "talk") {
        setModal("");
        openTalk(link.id);
        return;
      }
      // Bosh sahifa viktorinani manzildan o'qiydi — yangidan ochiladi.
      setModal("");
      window.history.replaceState(null, "", appLinkPath(link));
      setHomeKey((key) => key + 1);
      go("home");
    };
  });
  useEffect(() => {
    const onLink = (event: Event) => openAppLink.current((event as CustomEvent<AppLink>).detail);
    window.addEventListener(APP_LINK_EVENT, onLink);
    return () => window.removeEventListener(APP_LINK_EVENT, onLink);
  }, []);

  // Havola telefon brauzerida ochilgan bo'lsa — ilovada davom etish taklifi.
  useEffect(() => {
    const href = takeAppOffer();
    // Ochiq post oynasi sahifaning qolgan qismini bosib bo'lmaydigan qiladi — taklif bundan mustasno.
    if (href) toast("Bir Ilm ilovasi bormi?", { duration: 12_000, style: { pointerEvents: "auto" }, action: { label: "Ilovada ochish", onClick: () => { window.location.href = href; } } });
  }, []);

  // Parolni tiklash havolasi (/?reset=<token>): token manzildan darhol olib tashlanadi.
  const [resetToken, setResetToken] = useState("");
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);

  // Navbar: sahifa surilganda shaffof-xira (blur) holatga o'tadi; balandligi CSS'ga beriladi —
  // bosh sahifadagi koshinli blok navbar ortidan boshlanib, u bilan bitta yaxlit blok bo'lib ko'rinadi.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const headerObserver = useRef<ResizeObserver | null>(null);
  // Navbar keyinroq (yuklanish ekranidan so'ng) paydo bo'ladi — shuning uchun callback ref.
  const headerRef = useCallback((header: HTMLElement | null) => {
    headerObserver.current?.disconnect();
    headerObserver.current = null;
    if (!header) return;
    // Telefonda navbar suzuvchi kapsula: tepasidagi bo'shliq (margin) ham u egallagan joyga kiradi.
    const observer = new ResizeObserver(() => {
      const gap = parseFloat(getComputedStyle(header).marginTop) || 0;
      document.documentElement.style.setProperty("--app-header-h", `${header.offsetHeight && header.offsetHeight + gap}px`);
    });
    observer.observe(header);
    headerObserver.current = observer;
  }, []);
  const catalogItems = useCatalog().items;
  const inbox = useNotifications(Boolean(viewer?.signedIn));
  // Qo'ng'iroqcha — faqat Bir Ilm: yangi e'lonlar va bildirishnomalar. Do'kon xabarlari faqat do'kon ichida.
  const bell = unreadAnnouncements.length + inbox.unread;
  const badge = bell > 0 ? <span className="bell-badge">{bell > 9 ? "9+" : bell}</span> : null;
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("reset");
    if (!token || !RESET_TOKEN_PATTERN.test(token)) return;
    window.history.replaceState(null, "", window.location.pathname);
    queueMicrotask(() => setResetToken(token));
  }, []);

  // Google/Telegram'dan qaytganda natijani ko'rsatib, manzilni tozalaymiz.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const result = query.get("login");
    if (!result) return;
    if (result === "ok") toast.success("Hisobingizga kirdingiz");
    else if (result === "2fa") queueMicrotask(() => setTwoFactorOpen(true));
    else if (result === LOGIN_UNREGISTERED) {
      const message = query.get("message") ?? "";
      queueMicrotask(() => { setRegisterNotice(message); setLoginOpen(true); });
    }
    else toast.error(query.get("message") || "Kirib bo‘lmadi. Qayta urinib ko‘ring.");
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setData(getInitialState());
      setCachedSignedIn(readStoredIdentity()?.signedIn === true);
      const nav = readNav();
      const about = takeAboutLink();
      const talk = takeTalkLink();
      if (talk) {
        setTab("talks");
        requestTalk(talk);
      } else if (about) setTab("about");
      else if (new URLSearchParams(window.location.search).has("delete-account")) {
        // birilm.uz/delete-account sahifasidagi tugma; mehmonga profilning o'zi kirish oynasini ochadi.
        window.history.replaceState(null, "", window.location.pathname);
        setProfileEntry((prev) => ({ screen: "delete", nonce: prev.nonce + 1 }));
        setTab("profile");
      }
      else if (nav.tab !== "home") setTab(nav.tab);
      setAdminPage(toAdminPage(nav.adminPage));
      if (nav.store && !about && !talk) {
        setStoreRoute({ entry: "home", nonce: 0, restore: nav.storeState });
        setStore(true);
      }
      // Telegram ochilganda telefon ilovani yopib qo'ygan bo'lsa, kirish oynasi qayta ochilib, oxiriga yetkazadi
      // (suhbatga kirish so'ralgan bo'lsa — oynani «Suhbatlar»ning o'zi ochadi).
      if (pendingTelegramLogin() && !requestedTalk()) setLoginOpen(true);
      setNavReady(true);
      setReady(true);
      setNow(Date.now());
      setSession(nextSessionAfter(Date.now()));
    });

    // Ism server bilan bir xil bo'lsin (Telegram/Google bilan kirganda ism o'sha yerdan keladi).
    fetch("/api/v1/auth/session")
      .then((r) => (r.ok ? (r.json() as Promise<{ data?: { name?: string; userId?: string; signedIn?: boolean } }>) : null))
      .then((body) => {
        const viewer = body?.data;
        if (!viewer?.userId) return;
        const { guestChanged, signedOut } = identityTransition({ userId: viewer.userId, signedIn: Boolean(viewer.signedIn) });
        if (viewer.signedIn) {
          const serverName = viewer.name;
          if (serverName && serverName !== GUEST_NAME) setData((value) => (value.name === serverName ? value : { ...value, name: serverName }));
        } else {
          // Mehmon: qurilmada qolgan shaxsiy ism ishlatilmaydi; chiqishda «Muhim fikr» ham qurilmadan o'chadi
          // (u hisobda saqlangan, qayta kirganda tiklanadi).
          setData((value) => (value.name === GUEST_NAME && !(signedOut && value.note) ? value : { ...value, name: GUEST_NAME, note: signedOut ? "" : value.note }));
        }
        if (guestChanged) toast.info("Mehmon sessiyasi yangilandi: oldingi serverdagi natijalar bu sessiyada ko‘rinmaydi.");
      })
      .catch(() => {});

    fetch("/api/app-state")
      .then((response) => response.json())
      .then((payload) => {
        const appState = payload as {
          comments?: CommunityComment[];
          leaderboard?: LeaderboardMember[];
          me?: LeaderboardMember | null;
          note?: string;
        };
        if (Array.isArray(appState.comments) && appState.comments.length) {
          setData((value) => ({ ...value, comments: appState.comments! }));
        }
        if (Array.isArray(appState.leaderboard)) {
          setServerLeaders(appState.leaderboard);
        }
        if (appState.me !== undefined) setServerMe(appState.me);
        if (typeof appState.note === "string") {
          const remote = appState.note;
          serverNote.current = remote;
          // Mahalliy eslatma bo'sh bo'lsa, serverdagisi tiklanadi; bo'lmasa mahalliysi serverga yuboriladi.
          setData((value) => (value.note || !remote ? value : { ...value, note: remote }));
          setNoteReady(true);
        }
      })
      .catch(() => {});

    // Soat har 30 soniyada yangilanadi: ekranda faqat kun/soat/daqiqa ko'rsatiladi.
    const tick = setInterval(() => {
      setNow(Date.now());
      setSession(nextSessionAfter(Date.now()));
    }, 30_000);

    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(data));
    } catch {
      toast.error("Xotira to'ldi. O'zgarish saqlanmadi");
    }
  }, [data, ready]);

  function updateProgress(page: number) {
    const total = data.total;
    if (!Number.isInteger(page) || page < 0 || page > total) {
      throw Error("Sahifa noto'g'ri");
    }
    const advanced = page > data.page;
    setData((value) => ({ ...value, page, total }));
    if (advanced) touchActivity();
    void syncState({ type: "progress", page, total });
  }

  // Tool bir marta ro'yxatga olinadi; `execute` esa har doim eng so'nggi render'dagi `updateProgress`ni chaqiradi.
  const updateProgressRef = useRef(updateProgress);
  useEffect(() => {
    updateProgressRef.current = updateProgress;
  });

  useEffect(() => {
    const ctx = (
      document as Document & {
        modelContext?: { registerTool: (tool: unknown, options: unknown) => void };
      }
    ).modelContext;
    if (!ctx) return;

    const ctrl = new AbortController();
    try {
      ctx.registerTool(
        {
          name: "set_reading_progress",
          description: "O'qilgan sahifani yangilash",
          inputSchema: {
            type: "object",
            properties: { page: { type: "integer", minimum: 0 } },
            required: ["page"],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: false },
          execute: ({ page }: { page: number }) => {
            updateProgressRef.current(page);
            return { page };
          },
        },
        { signal: ctrl.signal },
      );
    } catch {}

    return () => ctrl.abort();
  }, []);




  if (!ready) {
    return (
      <main className="splash">
        <Brand />
        <p>Kitobxonlik sari...</p>
      </main>
    );
  }

  return (
    <>
      <ExitGuard />
      <Toaster richColors position="top-center" />
      {viewer && <LoginDialog viewer={viewer} open={loginOpen} onOpenChange={(open) => { setLoginOpen(open); if (!open) setRegisterNotice(""); }} initialMode={registerNotice ? "register" : "login"} notice={registerNotice} />}
      {store && (
        <BookStore
          key={storeRoute?.nonce ?? 0}
          route={storeRoute}
          onBack={() => { setStore(false); window.scrollTo({ top: 0 }); }}
          onAdminCenter={() => { setStore(false); go("admin"); }}
        />
      )}
      <div hidden={store} className={`app-shell${tab === "home" ? " show-mobile-home" : ""}${tab === "community" ? " show-community" : ""}${tab === "shelf" ? " show-mobile-shelf" : ""}${tab === "talks" ? " show-talks" : ""}${tab === "profile" ? " show-profile" : ""}${innerHeader ? " has-inner" : ""}`}>
        <Dock
          mode="main"
          label="Asosiy bo'limlar"
          left={nav.slice(0, 2).map(([id, label, icon]) => ({ id, label, icon, active: tab === id, onClick: () => go(id) }))}
          right={nav.slice(2, 4).map(([id, label, icon]) => ({ id, label, icon, active: tab === id, onClick: () => go(id) }))}
          center={{ label: "Do‘kon", ariaLabel: "Book Store'ni ochish", icon: Store, onClick: () => { setStore(true); window.scrollTo({ top: 0 }); } }}
        />

        <main className="app-main">
          <header ref={headerRef} className={`app-header${scrolled ? " is-scrolled" : ""}${innerHeader ? " is-inner" : ""}`}>
            {innerHeader && <InnerBar header={innerHeader} />}
            <Brand onHome={() => go("home")} />
            <div className="header-actions">
              <button type="button" className="streak-chip" data-active={streak > 0} title="Kunlik streak" aria-label={`Kunlik streak: ${streak} kun. Faollar reytingini ochish`} onClick={() => go("leaders")}>
                <span className="streak-flame" aria-hidden="true"><Flame size={17} strokeWidth={2.2} /></span>
                <b>{streak}</b><small>kun</small>
              </button>
              {viewer?.role === "admin" && <button type="button" className="admin-entry" aria-label="Admin boshqaruvi" title="Admin boshqaruvi" onClick={() => go("admin")}><Crown size={17} aria-hidden="true" /><span>Admin<i> boshqaruvi</i></span></button>}
              <PomodoroButton className="icon-btn" />
              <button className="icon-btn" aria-label="Bildirishnomalar" onClick={() => setModal("notifications")}><Bell size={21} strokeWidth={1.9} />{badge}</button>
              <button className="topbar-avatar" aria-label="Profil" onClick={() => go("profile")}>{viewer?.avatarUrl ? <img src={absoluteUrl(viewer.avatarUrl)} alt="" referrerPolicy="no-referrer" /> : <span>{shownName.slice(0, 1).toUpperCase()}</span>}</button>
            </div>
          </header>

          <InnerHeaderProvider value={inner.register}>
          <Tabs value={tab} onValueChange={go} className="app-tabs">
            <div className="workspace">
              <div className={`page-heading${innerHeader ? " is-inner" : ""}`}>
                {innerHeader ? (
                  <div className="heading-inner">
                    <button type="button" className="heading-back" aria-label="Orqaga" onClick={innerHeader.onBack}><ChevronLeft size={22} /></button>
                    <h1>{innerHeader.title}</h1>
                    <InnerActions header={innerHeader} />
                  </div>
                ) : (
                  <h1>
                    {tab === "home"
                      ? <>Assalomu alaykum, <em>{shownName}</em></>
                      : nav.find((item) => item[0] === tab)?.[1]}
                  </h1>
                )}
                <div className="heading-actions">
                  <PomodoroButton className="icon-btn" />
                  <button className="icon-btn" aria-label="Bildirishnomalar" onClick={() => setModal("notifications")}><Bell size={21} strokeWidth={1.9} />{badge}</button>
                </div>
              </div>

              <TabsContent value="home">
                <div className="desktop-home">
                  <BookDiscovery shelf={data.shelf} page={data.page} total={data.total} streak={streak} onNavigate={go} onOpen={book => { setSelected(book); setModal("book"); }} onToggle={book => { const saved = data.shelf.includes(book.id); update({ shelf: saved ? data.shelf.filter(id => id !== book.id) : [...data.shelf, book.id] }); toast.success(saved ? "Javondan olindi" : "Javonga qo‘shildi"); }} />
                  <ReadingDashboard mode="feed" name={shownName} pages={data.page} total={data.total} shelf={data.shelf} shelfCount={data.shelf.length} streak={streak} />
                </div>
                <MobileScreens
                  key={homeKey}
                  session={session}
                  now={now}
                  reminderOn={data.talk}
                  onContinue={(book) => {
                    // Kitob bo'lsa pleerda ochiladi, bo'lmasa Javonim'dagi audiokitoblar.
                    if (book) requestAudio(book.id);
                    go("shelf");
                  }}
                  onOpenNotifications={() => setModal("notifications")}
                  onOpenTalks={() => go("talks")}
                  onJoinTalk={openTalk}
                  onOpenAbout={() => go("about")}
                  onOpenCommunity={() => go("community")}
                  onOpenPost={(postId) => openPost(postId)}
                  onOpenBook={(book) => {
                    setSelected(book);
                    setModal("book");
                  }}
                  onAddReminder={() => {
                    if (data.talk) toast("Eslatma allaqachon yoqilgan");
                    else {
                      update({ talk: true });
                      toast.success("Shanba, 18:00 (UZB) uchun eslatma qo‘shildi");
                    }
                  }}
                />
              </TabsContent>

              <TabsContent value="community">
                <section className="community-screen" aria-label="Gurung">
                  <ReadingDashboard mode="feed" name={shownName} pages={data.page} total={data.total} shelf={data.shelf} shelfCount={data.shelf.length} streak={streak} focus={focusPost} />
                </section>
              </TabsContent>

              <TabsContent value="talks" forceMount className="talks-tab">
                <LiveSession name={shownName} date={session} />
              </TabsContent>

              <TabsContent value="shelf">
                <div className="desktop-shelf">
                  <BookDiscovery library shelf={data.shelf} page={data.page} total={data.total} streak={streak} onNavigate={go} onOpen={book => { setSelected(book); setModal("book"); }} onToggle={book => { const saved = data.shelf.includes(book.id); update({ shelf: saved ? data.shelf.filter(id => id !== book.id) : [...data.shelf, book.id] }); toast.success(saved ? "Javondan olindi" : "Javonga qo‘shildi"); }} />
                </div>
                <MobileLibrary
                  shelf={data.shelf}
                  page={data.page}
                  total={data.total}
                  streak={streak}
                  onToggleSave={(id) => {
                    const saved = data.shelf.includes(id);
                    update({ shelf: saved ? data.shelf.filter((item) => item !== id) : [...data.shelf, id] });
                    toast.success(saved ? "Saqlangandan olindi" : "Saqlanganlarga qo‘shildi");
                  }}
                />
              </TabsContent>

              <TabsContent value="profile">
                <ProfileScreens key={profileEntry.nonce} initialScreen={profileEntry.screen} name={data.name} page={data.page} total={data.total} shelf={data.shelf} shelfCount={data.shelf.length} streak={streak} rank={myRank} points={serverMe?.score ?? 0} onNavigate={go} onRename={(name) => setData((value) => ({ ...value, name }))} onNotifications={() => setModal("notifications")} onOpenPost={openPost} />
              </TabsContent>
              <TabsContent value="about">
                <About
                  onBack={() => back("about")}
                  onOpenTalks={() => go("talks")}
                  settingsOpen={aboutSettings}
                  onOpenSettings={() => showAboutSettings(true)}
                  onCloseSettings={() => showAboutSettings(false)}
                />
              </TabsContent>
              <TabsContent value="admin">
                <AdminCenter page={adminPage} onPage={setAdminPage} onBack={() => back("admin")} onOpenPost={openPost} />
              </TabsContent>
              <TabsContent value="leaders">
                <LeadersHeader onBack={() => back("leaders")} />
                <div className="leaders-grid">
                  <section className="leaderboard-panel">
                    <div className="section-row tight">
                      <h3>Faollar doskasi</h3>
                      <span>Top {leaders.length}</span>
                    </div>
                    <div className="leader-list">
                      {leaders.map((leader, index) => (
                        <article
                          className={`leader-row${leader.current ? " current" : ""}`}
                          key={`${leader.id}-${leader.current ? "me" : "seed"}`}
                        >
                          <span className="rank">
                            {index === 0 ? <Crown size={19} /> : index + 1}
                          </span>
                          <div>
                            <strong>{leader.name}</strong>
                            <small>
                              {leader.pages} sahifa · {leader.comments} izoh · {leader.books} kitob
                            </small>
                          </div>
                          <span className="score">{leader.score}</span>
                        </article>
                      ))}
                    </div>
                  </section>
                </div>
              </TabsContent>
            </div>
          </Tabs>
          </InnerHeaderProvider>

          <FocusTimer onComplete={async session => {
            const response = await fetch("/api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "focus", name: shownName, ...session }) });
            if (!response.ok) throw Error("Seans saqlanmadi");
            window.dispatchEvent(new Event("bir-focus-saved"));
          }} />

          <footer className="desktop-footer">
            <span>Sinang · qo‘llang · ulashing</span> <SocialLinks variant="inline" /> <span><a href="/privacy">Maxfiylik siyosati</a> · © Bir Ilm</span>
          </footer>
        </main>
      </div>

      <TwoFactorDialog open={twoFactorOpen} onClose={() => setTwoFactorOpen(false)} />
      {reading && <EbookReader book={reading} onClose={() => setReading(null)} />}
      <Dialog open={Boolean(resetToken)} onOpenChange={(open) => { if (!open) setResetToken(""); }}>
        <DialogContent className="app-dialog">
          <DialogTitle>Yangi parol</DialogTitle>
          <DialogDescription>Hisobingiz uchun yangi parol o‘rnating.</DialogDescription>
          {resetToken && <ResetPasswordForm token={resetToken} />}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!data.onboarded || Boolean(modal)}
        onOpenChange={(open) => {
          if (!open && data.onboarded) {
            setClosingModal(modal);
            setModal("");
          }
        }}
      >
        <DialogContent className={dialogKind === "notifications" ? "app-dialog scroll-open" : "app-dialog"} showCloseButton={false}>
          {dialogKind === "notifications" && (
            <>
              <span className="scroll-rod is-left" aria-hidden="true" />
              <span className="scroll-rod is-right" aria-hidden="true" />
            </>
          )}
          {/* Bildirishnomalarda sarlavha va izoh ko'rinmaydi (ro'yxatning o'zi yetarli) — faqat ekran o'quvchilar uchun. */}
          <DialogTitle className={data.onboarded && dialogKind === "notifications" ? "sr-only" : undefined}>
            {!data.onboarded
              ? "Bir haftada bitta kitob"
              : ({
                  note: "Muhim fikringiz",
                  book: selected?.title ?? "Kitob",
                  notifications: "Bildirishnomalar",
                } as Record<string, string>)[dialogKind]}
          </DialogTitle>
          <DialogDescription className={data.onboarded && dialogKind !== "note" ? "sr-only" : undefined}>
            {!data.onboarded
              ? "Har kuni o'qing. Hafta oxirida kitobni birga tahlil qiling."
              : dialogKind === "notifications"
                ? "O‘qilmagan reaksiya va izohlar, do‘kon xabarlari va e‘lonlar."
                : dialogKind === "book"
                  ? "Kitob haqida ma’lumot."
                  : "Yozganingiz o‘zi saqlanadi."}
          </DialogDescription>

          {!data.onboarded ? (
            <>
              <div className="onboarding-brand">
                <Brand />
              </div>
              <p>O&apos;qish progressi, chat, javon, reyting va streak bir joyda.</p>
              <button
                className="button"
                onClick={() => {
                  const next = {
                    ...data,
                    onboarded: true,
                    name: data.name.trim() || "Kitobxon",
                  };
                  setData(next);
                  void syncState({ type: "profile" });
                }}
              >
                Boshlash <ChevronRight size={18} />
              </button>
            </>
          ) : (
            <>

              {dialogKind === "note" && (
                <textarea
                  className="note-input"
                  aria-label="Muhim fikr"
                  placeholder="Bugun nimani o'rgandingiz?"
                  value={data.note}
                  maxLength={5000}
                  onChange={(event) => {
                    update({ note: event.target.value });
                  }}
                  onBlur={() => {
                    if (data.note.trim().length > 8) touchActivity();
                  }}
                />
              )}

              {dialogKind === "book" && selected && (
                <>
                  <div className="book-detail-head">
                    <span className="book-detail-cover" style={{ backgroundColor: selected.color }}>{selected.coverUrl ? <img src={selected.coverUrl} alt="" /> : selected.title}</span>
                    <div>
                      <p className="muted">{selected.author}</p>
                      {selected.audioUrl
                        ? <p className="book-detail-meta"><Headphones size={18}/> {selected.audioSeconds ? `${Math.floor(selected.audioSeconds / 3600)} soat ${Math.round((selected.audioSeconds % 3600) / 60)} daqiqa` : "Audiokitob"}</p>
                        : audioLinkOf(selected) && <p className="book-detail-meta book-detail-link"><Headphones size={18}/> <span>{audioLinkOf(selected)!.label} · {audioLinkOf(selected)!.display}</span></p>}
                    </div>
                  </div>
                  {selected.summary && <p>{selected.summary}</p>}
                  {selected.ebook?.source && <EbookSourceNote source={selected.ebook.source} />}
                  <div className="book-detail-actions">
                    {selected.ebook && <button className="button" onClick={() => { setModal(""); setReading(selected); }}><BookOpen size={17}/> Kitobni o‘qish</button>}
                    {selected.audioUrl && <button className="button" onClick={() => { setModal(""); go("shelf"); }}><Headphones size={17}/> Javonimda tinglash</button>}
                    <ListenLink book={selected} />
                    <button
                      className="button secondary"
                      onClick={() => {
                        const isSaved = data.shelf.includes(selected.id);
                        update({ shelf: isSaved ? data.shelf.filter((id) => id !== selected.id) : [...data.shelf, selected.id] });
                        touchActivity();
                        toast.success(isSaved ? "Javondan olindi" : "Javonga qo'shildi");
                      }}
                    >
                      {data.shelf.includes(selected.id) ? "Javondan olish" : "Javonga qo'shish"}
                    </button>
                  </div>
                </>
              )}

              {dialogKind === "notifications" && (
                <NotificationCenter
                  notifications={inbox.items}
                  announcements={unreadAnnouncements}
                  onOpenNotification={(item) => {
                    void markNotificationsRead({ ids: [item.id] });
                    if (item.type === "appeal") {
                      setModal("");
                      go("profile:appeals");
                      return;
                    }
                    if (item.type === "week_book") {
                      const book = catalogItems.find((entry) => entry.id === item.bookId);
                      setModal("");
                      if (book) {
                        setSelected(book);
                        setModal("book");
                      } else go("shelf");
                      return;
                    }
                    openPost(item.postId, item.replyId);
                  }}
                  onOpenAnnouncement={(item) => {
                    markAnnouncementsRead([item.id]);
                    openPost(item.id);
                  }}
                  onReadAll={() => {
                    if (inbox.items.length) void markNotificationsRead({ all: true });
                    markAnnouncementsRead(unreadAnnouncements.map((item) => item.id));
                  }}
                />
              )}


              <DialogClose asChild>
                <button
                  className="button secondary"
                  onClick={() => {
                    if (!data.name.trim()) update({ name: "Kitobxon" });
                  }}
                >
                  Tayyor
                </button>
              </DialogClose>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
