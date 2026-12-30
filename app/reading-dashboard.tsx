"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookOpen, UserPlus, UserCheck, Flame, Clock, Users, RefreshCw, X, NotebookPen, Pencil, Save, ShieldCheck, Newspaper, ImagePlus, Search, SquarePlus } from "lucide-react";
import { useCatalog } from "@/lib/api/books-client";
import { canModerate } from "@/shared/contract/roles";
import FeedFilter, { type FeedOption } from "./feed-filter";
import { toast } from "sonner";
import { useViewer } from "@/lib/api/roles-client";
import { RoleChip } from "./role-badge";
import type { SocialData, ReadingPost } from "./social-types";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { LoginDialog } from "./login-dialog";
import type { BookOption } from "./community/book-picker";
import { Composer, type ComposerPreset } from "./community/composer";
import { CreateSheet } from "./community/create-sheet";
import { PostCard, PostReader, type PostActions } from "./community/post-card";
import { LoginRequiredError, apiCall } from "./community/upload";
import { useInfiniteScroll, useViewTracker } from "./community/feed-hooks";
import { ReaderSearch } from "./community/reader-search";
import { ReaderSuggestions } from "./community/reader-suggestions";
import { WeekPrompt } from "./community/week-prompt";
import { absoluteUrl } from "@/lib/api/config";
import { setUserBlocked, useBlocksVersion } from "@/lib/api/safety-client";
import ReportDialog, { type Reported } from "./report-dialog";

const empty: SocialData = { userId: "", role: "user", signedIn: false, reportedPosts: 0, posts: [], readers: [], following: [], followers: 0, focusMinutes: 0, sessions: 0, profile: null, authorProfile: null };

/** Tashqaridan ochiladigan post (bildirishnoma, Faollik); `nonce` — bir postni qayta ochish uchun. */
export type PostFocus = { postId: string; replyId: string | null; nonce: number };

const NO_SHELF: string[] = [];

export default function ReadingDashboard({ name, pages, total = 0, shelf = NO_SHELF, shelfCount, streak, mode, focus = null }: {
  name: string;
  pages: number;
  /** Haftaning kitobidagi umumiy bet (progress uchun). */
  total?: number;
  /** Javondagi kitoblar: muharrirdagi kitob tanlash ro'yxatida birinchi ko'rinadi. */
  shelf?: string[];
  shelfCount: number;
  streak: number;
  mode: "feed" | "profile";
  focus?: PostFocus | null;
}) {
  const viewer = useViewer();
  const catalog = useCatalog();
  const [data, setData] = useState<SocialData>(empty);
  const [scope, setScope] = useState(mode === "profile" ? "mine" : "all");
  const [author, setAuthor] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [composing, setComposing] = useState(false);
  const [preset, setPreset] = useState<ComposerPreset | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<ReadingPost | null>(null);
  const [bio, setBio] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [reader, setReader] = useState<ReadingPost | null>(null);
  const [highlightReply, setHighlightReply] = useState<string | null>(null);
  const [readerLoading, setReaderLoading] = useState(false);
  const [reported, setReported] = useState<Reported | null>(null);
  const blocks = useBlocksVersion();
  const moderator = canModerate(data.role);

  // Gurungdagi «Barchasi» — ommabop tartib (ko'rish, yurakcha, izoh): har yangilanishda qayta saralanadi.
  const hot = mode === "feed" && scope === "all" && !author;
  /** `page` berilsa — davomi (oxiriga qo'shiladi), aks holda lenta boshidan. */
  const reload = useCallback(async (signal?: AbortSignal, page?: { before?: string; offset: number }) => {
    const query = new URLSearchParams({ scope });
    if (author) query.set("author", author);
    if (hot) {
      query.set("sort", "hot");
      if (page) query.set("offset", String(page.offset));
    } else if (page?.before) query.set("before", page.before);
    const response = await fetch(`/api/social?${query}`, { signal });
    if (!response.ok) throw Error("Lenta yuklanmadi. Qayta urinib ko'ring.");
    const next = await response.json() as SocialData;
    setData(old => ({ ...next, posts: page ? [...old.posts, ...next.posts.filter(p => !old.posts.some(o => o.id === p.id))] : next.posts }));
    setMore(next.hasMore ?? next.posts.length === 20);
    setError("");
  }, [scope, author, hot]);

  useEffect(() => {
    const ctrl = new AbortController();
    queueMicrotask(() => {
      if (ctrl.signal.aborted) return;
      setLoading(true);
      void reload(ctrl.signal).catch(e => { if (!ctrl.signal.aborted) setError(e.message); }).finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    });
    return () => ctrl.abort();
  }, [reload, blocks]);

  useEffect(() => {
    const refreshFocus = () => { void reload().catch(() => {}); };
    window.addEventListener("bir-focus-saved", refreshFocus);
    return () => window.removeEventListener("bir-focus-saved", refreshFocus);
  }, [reload]);

  useEffect(() => {
    if (!data.userId) return;
    void fetch("/api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "profile", name }) }).catch(() => {});
  }, [data.userId, name]);

  const requireLogin = useCallback(() => setLoginOpen(true), []);

  async function write(payload: Record<string, unknown>) {
    const response = await fetch("/api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, name }) });
    if (!response.ok) {
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (response.status === 401) throw new LoginRequiredError(result.error || "Avval tizimga kiring.");
      throw Error(result.error || "Saqlanmadi.");
    }
  }

  const fetchPost = useCallback(async (id: string): Promise<ReadingPost | null> => {
    const response = await fetch(`/api/social?post=${encodeURIComponent(id)}`);
    if (!response.ok) return null;
    return ((await response.json()) as SocialData).posts[0] ?? null;
  }, []);

  const openPost = useCallback(async (post: ReadingPost | string) => {
    const id = typeof post === "string" ? post : post.id;
    if (typeof post !== "string") setReader(post.truncated ? null : post);
    setReaderLoading(true);
    const full = await fetchPost(id).catch(() => null);
    setReaderLoading(false);
    if (full) setReader(full);
    else if (typeof post === "string" || post.truncated) { setReader(null); toast.error("Post topilmadi yoki o'chirilgan."); }
  }, [fetchPost]);

  // Ulashilgan havola: /?post=<id> — postni darhol ochamiz.
  useEffect(() => {
    if (mode !== "feed") return;
    const query = new URLSearchParams(window.location.search);
    const id = query.get("post");
    if (!id) return;
    query.delete("post");
    window.history.replaceState(null, "", `${window.location.pathname}${query.size ? `?${query}` : ""}`);
    queueMicrotask(() => void openPost(id));
  }, [mode, openPost]);

  // Bildirishnoma yoki Faollikdan: post o'qish oynasida ochiladi, izoh bo'lsa unga olib boriladi.
  useEffect(() => {
    if (!focus) return;
    queueMicrotask(() => {
      setHighlightReply(focus.replyId);
      void openPost(focus.postId);
    });
  }, [focus, openPost]);

  /** Lentadagi va ochiq o'qish oynasidagi postni birga yangilaydi. */
  const patchPost = useCallback((id: string, change: (post: ReadingPost) => ReadingPost) => {
    setData(old => ({ ...old, posts: old.posts.map(p => (p.id === id ? change(p) : p)) }));
    setReader(old => (old?.id === id ? change(old) : old));
  }, []);

  async function action(payload: Record<string, unknown>, success: () => void = () => {}) {
    setBusy(true);
    try {
      await write(payload);
      success();
      try { await reload(); } catch { setError("Saqlandi, lekin lenta yangilanmadi. Yangilash tugmasini bosing."); }
      return true;
    } catch (e) {
      if (e instanceof LoginRequiredError) requireLogin();
      else toast.error(e instanceof Error ? e.message : "Saqlanmadi.");
      return false;
    }
    finally { setBusy(false); }
  }

  async function refresh(page?: { before?: string; offset: number }) {
    setLoading(true);
    try { await reload(undefined, page); }
    catch (e) { setError(e instanceof Error ? e.message : "Lenta yuklanmadi."); }
    finally { setLoading(false); }
  }

  // Cheksiz lenta: oxirga yaqinlashganda keyingi sahifa o'zi yuklanadi (bir vaqtda bitta so'rov).
  const feedRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadingMore = useRef(false);
  const loadMore = useCallback(() => {
    if (loadingMore.current) return;
    loadingMore.current = true;
    const page = { before: data.posts.at(-1)?.id, offset: data.posts.length };
    setLoading(true);
    reload(undefined, page)
      .catch(e => setError(e instanceof Error ? e.message : "Lenta yuklanmadi."))
      .finally(() => { loadingMore.current = false; setLoading(false); });
  }, [data.posts, reload]);
  useInfiniteScroll(sentinelRef, loadMore, more && !loading && !error);
  useViewTracker(feedRef, data.posts.map(p => p.id).join(","), mode === "feed");
  const [searchOpen, setSearchOpen] = useState(false);

  const refreshReader = async (id: string) => {
    if (reader?.id !== id) return;
    const full = await fetchPost(id).catch(() => null);
    if (full) setReader(full);
  };

  const actions: PostActions = {
    viewerId: data.userId,
    signedIn: data.signedIn,
    moderator,
    following: data.following,
    busy,
    requireLogin,
    openPost: post => void openPost(post),
    openAuthor: userId => { setReader(null); setAuthor(userId); setScope("all"); },
    follow: (target, follow) => void action({ type: "follow", target, follow }),
    react: (post, emoji) => {
      // Darhol ko'rsatamiz, server javobi bilan aniqlashtiramiz.
      const previous = { reactions: post.reactions, myReaction: post.myReaction };
      patchPost(post.id, p => {
        const counts = new Map(p.reactions.map(r => [r.emoji, r.count]));
        if (p.myReaction) counts.set(p.myReaction, (counts.get(p.myReaction) ?? 1) - 1);
        if (emoji) counts.set(emoji, (counts.get(emoji) ?? 0) + 1);
        return { ...p, myReaction: emoji, reactions: [...counts].filter(([, n]) => n > 0).map(([e, count]) => ({ emoji: e, count })).sort((a, b) => b.count - a.count) };
      });
      apiCall<{ reactions: ReadingPost["reactions"]; mine: string | null }>("/community/reactions", { method: "POST", body: JSON.stringify({ postId: post.id, emoji }) })
        .then(result => patchPost(post.id, p => ({ ...p, reactions: result.reactions, myReaction: result.mine })))
        .catch((e: unknown) => {
          patchPost(post.id, p => ({ ...p, ...previous }));
          if (e instanceof LoginRequiredError) requireLogin();
          else toast.error(e instanceof Error ? e.message : "Reaksiya saqlanmadi.");
        });
    },
    reply: async (postId, body, parentId) => {
      const ok = await action({ type: "reply", postId, body, ...(parentId ? { parentId } : {}) });
      if (ok) await refreshReader(postId);
      return ok;
    },
    deleteReply: replyId => void action({ type: "deleteReply", replyId }, () => { if (reader) void refreshReader(reader.id); }),
    edit: post => {
      void (async () => {
        const full = post.truncated ? await fetchPost(post.id).catch(() => null) : post;
        if (!full) { toast.error("Postni ochib bo'lmadi."); return; }
        setReader(null);
        setEditing(full);
        setComposing(true);
      })();
    },
    remove: post => void action({ type: "delete", postId: post.id }, () => { setReader(old => (old?.id === post.id ? null : old)); toast.success("Post o'chirildi."); }),
    report: (post, reason) => void action({ type: "report", postId: post.id, reason }, () => toast.success("Shikoyatingiz moderatorlarga yuborildi.")),
    reportReply: (id, name) => setReported({ target: "reply", id, name }),
    block: (userId, name) => {
      if (!window.confirm(`${name} bloklansinmi? Uning post va izohlari sizga ko‘rinmaydi, u sizga yoza olmaydi.`)) return;
      setUserBlocked({ userId, blocked: true })
        .then(() => { setReader(null); setAuthor(""); toast.success(`${name} bloklandi. Blokdan chiqarish: Menyu → Bloklangan kitobxonlar.`); })
        .catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Bloklanmadi."));
    },
    dismissReports: post => void action({ type: "dismissReports", postId: post.id }, () => toast.success("Shikoyat yopildi — post qoldi.")),
  };

  const startWriting = (next: ComposerPreset | null = null) => {
    if (!data.signedIn) { requireLogin(); return; }
    setEditing(null);
    setPreset(next);
    setComposing(true);
  };

  const openCreate = () => {
    if (!data.signedIn) { requireLogin(); return; }
    setCreateOpen(true);
  };

  // Muharrirdagi kitob tegi: haftaning kitobi va javondagilar birinchi, qidiruvda butun katalog.
  const books = useMemo<BookOption[]>(() => catalog.items.map(book => ({
    id: book.id,
    title: book.title,
    author: book.author,
    coverUrl: book.coverUrl,
    color: book.color,
    onShelf: shelf.includes(book.id),
    week: book.id === catalog.active?.id,
  })), [catalog.items, catalog.active, shelf]);
  const week = mode === "feed" && scope === "all" && !author ? catalog.active : null;

  const feedOptions: FeedOption[] = [
    { value: "all", label: mode === "feed" ? "Siz uchun" : "Barchasi" },
    { value: "following", label: mode === "feed" ? "Obunalar" : "Obunalarim", icon: mode === "feed" ? undefined : <Users size={16} aria-hidden="true" /> },
    mode === "profile" ? { value: "mine", label: "Postlarim", icon: <NotebookPen size={16} aria-hidden="true" /> } : { value: "announcements", label: "E'lonlar" },
    ...(moderator && mode === "feed" ? [{ value: "reported", label: "Shikoyatlar", icon: <ShieldCheck size={16} aria-hidden="true" />, badge: data.reportedPosts }] : []),
  ];

  const onPublished = async (id: string, edited: boolean) => {
    toast.success(edited ? "O'zgarishlar saqlandi." : "Joylandi!");
    if (mode === "feed" || (scope === "mine" && !author)) {
      try { await reload(); } catch { setError("Post saqlandi. Lentani yangilang."); }
    } else { setScope("mine"); setAuthor(""); }
    if (edited && reader?.id === id) void refreshReader(id);
  };

  const followButton = (id: string) => <button className="follow-button" disabled={busy || !data.userId} aria-pressed={data.following.includes(id)} onClick={() => void action({ type: "follow", target: id, follow: !data.following.includes(id) })}>
    {data.following.includes(id) ? <UserCheck size={17} /> : <UserPlus size={17} />}{data.following.includes(id) ? "Obunadasiz" : "Obuna"}
  </button>;

  // «Kitobxonlar bilan tanishing»: faqat umumiy lentada (filtrsiz), o'zidan tashqari faol kitobxonlar.
  const suggestions = useMemo(() => (mode === "feed" && scope === "all" && !author ? data.readers.filter(r => r.id !== data.userId).slice(0, 10) : []), [mode, scope, author, data.readers, data.userId]);
  const me = viewer?.avatarUrl ?? null;

  const authorName = useMemo(() => data.authorProfile?.name || data.readers.find(r => r.id === author)?.name || "Kitobxon", [data.authorProfile, data.readers, author]);

  const weekPrompt = week && <WeekPrompt book={week} pages={pages} total={total} disabled={!data.userId} onQuote={() => startWriting({ format: "card", book: week.title })} onWrite={() => startWriting({ format: "post", book: week.title })} />;

  return <div className={`reading-dashboard dashboard-${mode}`}>
    {mode === "profile" && <section className="social-profile" aria-label="Mening profilim">
      <div className="profile-identity"><span className="reader-avatar profile-avatar">{name.slice(0,1).toUpperCase()}</span><div><span className="profile-kicker">MENING DASHBOARDIM</span><h2>{name}</h2><p>{data.profile?.bio || "O'zingiz haqingizda qisqacha yozing."}</p></div></div>
      <button className="follow-button" disabled={!data.userId} onClick={() => { setBio(data.profile?.bio || ""); setEditingProfile(true); }}><Pencil size={16}/>Profilni tahrirlash</button>
      <div className="profile-counts"><button onClick={() => { setScope("mine"); setAuthor(""); }}><strong>{data.profile?.posts ?? 0}</strong> post</button><span><strong>{data.followers}</strong> kuzatuvchi</span><button onClick={() => { setScope("following"); setAuthor(""); }}><strong>{data.following.length}</strong> obuna</button></div>
    </section>}
    <Dialog open={editingProfile} onOpenChange={setEditingProfile}><DialogContent className="profile-editor"><DialogTitle>Profilni tahrirlash</DialogTitle><DialogDescription>O&apos;zim haqimda</DialogDescription><form onSubmit={e => { e.preventDefault(); void action({ type: "profile", bio }, () => { setEditingProfile(false); toast.success("Profil saqlandi."); }); }}><label htmlFor="reader-bio">Qisqacha ma&apos;lumot</label><textarea id="reader-bio" rows={5} maxLength={300} value={bio} onChange={e => setBio(e.target.value)} placeholder="Qiziqishlaringiz, sevimli kitoblaringiz..."/><div className="compose-footer"><span>{bio.length}/300</span><button className="button" disabled={busy}><Save size={17}/>{busy ? "Saqlanmoqda..." : "Saqlash"}</button></div></form></DialogContent></Dialog>
    {mode === "profile" && <div className="dashboard-metrics" aria-label="Shaxsiy dashboard">
      <div><BookOpen size={20}/><strong>{pages}<small>sahifa</small></strong><span>{shelfCount} kitob javonda</span></div>
      <div><Clock size={20}/><strong>{data.focusMinutes}<small>daqiqa</small></strong><span>{data.sessions} mutolaa seansi</span></div>
      <div><Flame size={20}/><strong>{streak}<small>kun</small></strong><span>Ketma-ket mutolaa</span></div>
      <div><Users size={20}/><strong>{data.followers}<small>kuzatuvchi</small></strong><span>{data.following.length} obuna</span></div>
    </div>}
    <div className="social-layout">
      <div className="social-main" ref={feedRef}>
        {mode === "feed" && <div className="z-feed-head">
          <h2>Gurung</h2>
          <button type="button" className="z-feed-icon" aria-label="Kitobxonlarni izlash" title="Izlash" onClick={() => setSearchOpen(true)}><Search size={22} strokeWidth={2} aria-hidden="true"/></button>
          <button type="button" className="z-feed-create" aria-label="Yaratish" title="Yaratish" aria-haspopup="dialog" aria-expanded={createOpen} disabled={!data.userId} onClick={openCreate}><SquarePlus size={23} strokeWidth={2} aria-hidden="true"/></button>
        </div>}
        <div className={`section-row${mode === "feed" ? " feed-head" : ""}`}>{mode === "profile" && <h2>{scope === "mine" ? "Mening postlarim" : scope === "following" ? "Obunalarim postlari" : "Barcha postlar"}</h2>}<div className="section-tools"><FeedFilter value={scope} onChange={v => { setScope(v); setAuthor(""); }} options={feedOptions} /><button className="icon-btn" aria-label="Lentani yangilash" title="Yangilash" disabled={loading || busy} onClick={() => { window.scrollTo({ top: 0 }); void refresh(); }}><RefreshCw size={19}/></button></div></div>
        {week && <div className="feed-inline">{weekPrompt}</div>}
        {mode === "profile" && <button type="button" className="compose-launch" disabled={!data.userId} onClick={() => startWriting()}>
          {/* eslint-disable-next-line @next/next/no-img-element -- foydalanuvchi avatari, tashqi manzil bo'lishi mumkin */}
          <span className="reader-avatar compose-me" aria-hidden="true">{me ? <img src={absoluteUrl(me)} alt="" referrerPolicy="no-referrer" /> : name.slice(0, 1).toUpperCase()}</span>
          <span className="compose-launch-text">{data.signedIn ? "O'qiganingizni yozib qoldiring…" : "Post yozish uchun tizimga kiring"}</span>
          <span className="compose-launch-icons" aria-hidden="true"><ImagePlus size={19}/><Newspaper size={19}/><NotebookPen size={19}/></span>
        </button>}
        <CreateSheet open={createOpen} onOpenChange={setCreateOpen} moderator={moderator} onPick={next => { setCreateOpen(false); startWriting(next); }} />
        <Composer open={composing} onOpenChange={open => { setComposing(open); if (!open) { setEditing(null); setPreset(null); } }} editing={editing} moderator={moderator} preset={preset} books={books} onPublished={(id, edited) => void onPublished(id, edited)} onLoginRequired={() => requireLogin()} />

        {author && <div className="author-filter"><span>{authorName} postlari</span><button className="icon-btn" title="Filtrni tozalash" aria-label="Filtrni tozalash" onClick={() => setAuthor("")}><X size={17}/></button></div>}
        {author && data.authorProfile && <section className="public-profile"><h3>{data.authorProfile.name}</h3><RoleChip role={data.authorProfile.role} /><p>{data.authorProfile.bio || "Hali o'zi haqida ma'lumot kiritmagan."}</p><span>{data.authorProfile.posts} post · {data.authorProfile.followers} kuzatuvchi</span>{author !== data.userId && followButton(author)}</section>}
        {error && <div className="feed-error" role="alert">{error}<button className="text-btn" disabled={loading} onClick={() => void refresh()}>Qayta urinish</button></div>}
        {loading && !data.posts.length ? <p className="feed-empty" role="status">Lenta yuklanmoqda...</p> : data.posts.length ? data.posts.map((post, index) => <PostEntry key={post.id} post={post} actions={actions} after={index === 0 && suggestions.length > 1 ? <ReaderSuggestions readers={suggestions} following={data.following} busy={busy} canFollow={Boolean(data.userId)} onFollow={(target, follow) => void action({ type: "follow", target, follow })} onOpen={id => { setAuthor(id); setScope("all"); window.scrollTo({ top: 0 }); }} /> : null} />) : !error && <div className="feed-empty"><BookOpen size={28}/><h3>{scope === "reported" ? "Ko'rib chiqiladigan shikoyat yo'q" : scope === "announcements" ? "Hozircha e'lonlar yo'q" : mode === "feed" ? "Hozircha postlar yo'q" : scope === "following" ? "Fikirdoshlaringizni toping" : "Hozircha postlar yo'q"}</h3><p>{mode === "feed" ? "Kitobxonlarning yangi postlari shu yerda ko'rinadi." : scope === "following" ? "Obuna bo'lgan kitobxonlaringizning postlari shu yerda ko'rinadi." : "O'qigan kitobingizdan sizga eng ta'sir qilgan fikrni ulashing."}</p></div>}
        {/* Belgi ko'ringanda keyingi sahifa o'zi yuklanadi; tugma — klaviatura va eski brauzerlar uchun. */}
        <div ref={sentinelRef} className="feed-sentinel" aria-hidden="true" />
        {more && loading && data.posts.length > 0 && <p className="feed-empty" role="status">Yuklanmoqda…</p>}
        {more && !loading && <button className="text-btn load-more" onClick={loadMore}>Yana ko&apos;rsatish</button>}
      </div>
      {/* Keng ekranda lenta yonidagi ustun; telefonda hafta kitobi va tanishtiruv lenta ichida turadi. */}
      {mode === "feed" && (weekPrompt || suggestions.length > 1) && <aside className="feed-aside" aria-label="Haftaning kitobi va kitobxonlar">
        {weekPrompt}
        {suggestions.length > 1 && <section className="feed-readers">
          <h3>Kitobxonlar bilan tanishing</h3>
          {suggestions.slice(0, 6).map(reader => <div className="feed-reader" key={reader.id}>
            <span className="reader-avatar" aria-hidden="true">{reader.name.slice(0, 1).toUpperCase()}</span>
            <button type="button" className="author-link" onClick={() => { setAuthor(reader.id); setScope("all"); window.scrollTo({ top: 0 }); }}>{reader.name}<small>{reader.posts} post</small></button>
            {followButton(reader.id)}
          </div>)}
        </section>}
      </aside>}
      {mode === "profile" && <aside className="social-aside">
        <section className="readers-section"><div className="section-row tight"><h3>Fikirdoshlar</h3><Users size={19}/></div>
          {!data.readers.some(r => r.id !== data.userId) && <p className="readers-empty">Davraga qo&apos;shilgan kitobxonlar shu yerda ko&apos;rinadi.</p>}
          {data.readers.filter(r => r.id !== data.userId).map(reader => <div className="reader-row" key={reader.id}><span className="reader-avatar">{reader.name.slice(0,1).toUpperCase()}</span><div><button className="author-link" onClick={() => { setAuthor(reader.id); setScope("all"); }}>{reader.name}</button><small>{reader.posts} post · {reader.followers} kuzatuvchi</small></div>{followButton(reader.id)}</div>)}
        </section>
      </aside>}
    </div>
    <ReportDialog item={reported} onClose={() => setReported(null)} />
    <PostReader post={reader} loading={readerLoading} actions={actions} highlightReplyId={highlightReply} onClose={() => { setReader(null); setReaderLoading(false); setHighlightReply(null); }} />
    {viewer && <LoginDialog viewer={viewer} open={loginOpen} onOpenChange={setLoginOpen} />}
    {mode === "feed" && <ReaderSearch open={searchOpen} onOpenChange={setSearchOpen} renderFollow={followButton} onOpenAuthor={id => { setAuthor(id); setScope("all"); window.scrollTo({ top: 0 }); }} />}
  </div>;
}

/** Post va (ixtiyoriy) undan keyingi blok: lenta ichiga «tanishing» qatorini qo'yish uchun. */
function PostEntry({ post, actions, after }: { post: ReadingPost; actions: PostActions; after: ReactNode }) {
  return <><PostCard post={post} actions={actions} />{after}</>;
}
