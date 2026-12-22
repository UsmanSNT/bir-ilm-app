"use client";

import ListenLink, { audioLinkOf } from "./listen-link";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, BookOpen, BookPlus, Bookmark, ChevronLeft, Flame, Headphones, Moon, Pause, Pencil, Play, Plus, Search, SkipBack, SkipForward } from "lucide-react";
import { toast } from "sonner";
import { useCatalog } from "@/lib/api/books-client";
import { useViewer } from "@/lib/api/roles-client";
import { coverTones } from "@/lib/book-cover";
import { canModerate } from "@/shared/contract/roles";
import type { Book } from "@/shared/contract";
import BookComments from "./book-comments";
import BookEditor from "./book-editor";
import EbookReader from "./ebook-reader";
import EbookSourceNote from "./ebook-source";
import {
  OPEN_AUDIO_EVENT,
  SPEEDS,
  addListened,
  dayKey,
  listenedLabel,
  parseLibrarySave,
  readLibrarySnapshot,
  takeAudioRequest,
  useLibrarySave,
  writeLibrarySave,
} from "./library-store";

type Screen = "catalog" | "player";
/** Javon bo'limlari: butun katalog, saqlangan, oxirigacha tinglangan va tinglash mumkin bo'lgan kitoblar. */
type ShelfFilter = "all" | "saved" | "finished" | "audio";

export function clock(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = String(safe % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

type Live = { id: string; playing: boolean; at: number; duration: number; part: number; speed: number; sleepUntil: number | null; sleepMinutes: number | null };

/** `index`-qism boshlanadigan joy (soniya) — oldingi qismlar uzunligi yig'indisi. */
function startOf(book: Book, index: number) {
  return book.tracks.slice(0, index).reduce((sum, t) => sum + t.seconds, 0);
}

/** Butun kitobdagi joy → qaysi qism va uning ichidagi joy. */
function locate(book: Book, at: number): { index: number; offset: number } {
  let start = 0;
  for (let index = 0; index < book.tracks.length; index++) {
    const length = book.tracks[index].seconds;
    if (index === book.tracks.length - 1 || at < start + length) return { index, offset: Math.max(0, at - start) };
    start += length;
  }
  return { index: 0, offset: 0 };
}

function loadPart(el: HTMLAudioElement, book: Book, index: number, offset: number) {
  const track = book.tracks[index];
  if (!track) return;
  el.dataset.book = book.id;
  el.dataset.part = String(index);
  el.dataset.start = String(startOf(book, index));
  el.src = track.url;
  el.currentTime = offset;
}

type MobileLibraryProps = {
  shelf: string[];
  /** Haftaning kitobi bo'yicha o'qilgan va jami sahifalar (foydalanuvchi profilidan). */
  page: number;
  total: number;
  streak: number;
  onToggleSave: (id: string) => void;
};

export default function MobileLibrary({ shelf, page, total, streak, onToggleSave }: MobileLibraryProps) {
  const catalog = useCatalog();
  const viewer = useViewer();
  const editor = canModerate(viewer?.role);
  const save = useLibrarySave();
  const [screen, setScreen] = useState<Screen>("catalog");
  // Shaxsiy ro'yxatlar alohida sahifa emas: shu sahifada katalog o'rniga tanlangan bo'lim ko'rsatiladi.
  const [filter, setFilter] = useState<ShelfFilter>("all");
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [editing, setEditing] = useState<{ book: Book | null } | null>(null);
  const [reading, setReading] = useState<Book | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Tinglash hisobini to'xtatib, yig'ilganini saqlaydi (kitob almashganda ham chaqiriladi).
  const stopCounting = useRef<() => void>(() => {});
  const [wanted, setWanted] = useState<string | null>(null);

  const byId = (id: string | null) => catalog.items.find((b) => b.id === id) ?? null;
  const active = byId(activeId);
  // Audio hodisalari bir marta ulanadi — katalogni ref orqali o'qiydi.
  const booksRef = useRef(catalog.items);
  useEffect(() => {
    booksRef.current = catalog.items;
  }, [catalog.items]);

  // Bitta audio element: sahifa ichida kitoblar almashsa ham shu ishlatiladi.
  useEffect(() => {
    const el = new Audio();
    el.preload = "metadata";
    audioRef.current = el;
    let lastSaved = 0;
    // Haqiqiy tinglangan vaqt: ijro paytidagi soat vaqti (orqaga/oldinga surish hisoblanmaydi).
    let tick: number | null = null;
    let pending = 0;
    const count = (stillPlaying: boolean) => {
      const now = Date.now();
      if (tick !== null) {
        const gap = now - tick;
        if (gap > 0 && gap < 3000) pending += gap / 1000;
      }
      tick = stillPlaying ? now : null;
    };
    const flush = () => {
      const id = el.dataset.book;
      if (id && pending >= 1) addListened(id, pending);
      pending = 0;
    };
    stopCounting.current = () => {
      count(false);
      flush();
    };
    // Joy butun kitob bo'yicha: oldingi qismlar uzunligi + shu qismdagi joy.
    const globalAt = () => Number(el.dataset.start || 0) + el.currentTime;
    const sync = () =>
      setLive((prev) => {
        if (!prev) return prev;
        const book = booksRef.current.find((b) => b.id === el.dataset.book);
        const single = Number.isFinite(el.duration) && (book?.tracks.length ?? 0) <= 1 ? el.duration : 0;
        return { ...prev, at: globalAt(), duration: book?.audioSeconds || single || prev.duration, part: Number(el.dataset.part || 0), playing: !el.paused };
      });
    const onTime = () => {
      sync();
      count(!el.paused);
      const id = el.dataset.book;
      if (id && Date.now() - lastSaved > 3000) {
        lastSaved = Date.now();
        flush();
        writeLibrarySave({ progress: { ...parseLibrarySave(readLibrarySnapshot()).progress, [id]: globalAt() }, last: id });
      }
    };
    const onPlay = () => {
      tick = Date.now();
      sync();
    };
    const onPause = () => {
      count(false);
      flush();
      sync();
    };
    const onEnded = () => {
      const id = el.dataset.book;
      const book = booksRef.current.find((b) => b.id === id);
      const nextPart = Number(el.dataset.part || 0) + 1;
      // Keyingi qism bo'lsa — to'xtamasdan davom etadi.
      if (book && nextPart < book.tracks.length) {
        el.dataset.part = String(nextPart);
        el.dataset.start = String(startOf(book, nextPart));
        el.src = book.tracks[nextPart].url;
        void el.play().catch(() => toast.error("Keyingi qism ochilmadi. Qayta bosing."));
        return;
      }
      count(false);
      flush();
      sync();
      if (id) {
        const current = parseLibrarySave(readLibrarySnapshot());
        writeLibrarySave({ finished: current.finished.includes(id) ? current.finished : [...current.finished, id], progress: { ...current.progress, [id]: 0 } });
        toast.success("Kitob tugadi — «Tugatilgan»larga qo‘shildi");
      }
    };
    const onError = () => {
      if (el.src) toast.error("Audio ochilmadi. Internetni tekshiring yoki keyinroq urinib ko‘ring.");
      sync();
    };
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("loadedmetadata", sync);
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);
    return () => {
      count(false);
      flush();
      const id = el.dataset.book;
      if (id && globalAt()) writeLibrarySave({ progress: { ...parseLibrarySave(readLibrarySnapshot()).progress, [id]: globalAt() } });
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, []);

  // Uyqu taymeri.
  useEffect(() => {
    if (!live?.sleepUntil) return;
    const timer = window.setInterval(() => {
      if (live.sleepUntil && Date.now() >= live.sleepUntil) {
        audioRef.current?.pause();
        setLive((prev) => (prev ? { ...prev, sleepUntil: null, sleepMinutes: null } : prev));
        toast("Uyqu taymeri tugadi");
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [live?.sleepUntil]);

  // Bosh sahifadagi «davom ettirish» so'rovi: kitob yuklangach pleerni ochib, ijroni boshlaymiz.
  useEffect(() => {
    const take = () => {
      const id = takeAudioRequest();
      if (id) setWanted(id);
    };
    take();
    window.addEventListener(OPEN_AUDIO_EVENT, take);
    return () => window.removeEventListener(OPEN_AUDIO_EVENT, take);
  }, []);

  useEffect(() => {
    if (!wanted || catalog.loading) return;
    const id = wanted;
    queueMicrotask(() => {
      setWanted(null);
      if (!byId(id)) return;
      openBook(id);
      if (byId(id)?.audioUrl) play(id);
    });
    // byId/openBook/play har renderda yangi, lekin so'rov bir marta bajariladi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, catalog.loading, catalog.items]);

  /** «Javonim» sarlavhasi: qidiruv va bo'lim tozalanib, javon boshiga qaytiladi. */
  function showLibraryHome() {
    setFilter("all");
    setQuery("");
    setScreen("catalog");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openBook(id: string) {
    setActiveId(id);
    setScreen("player");
    window.scrollTo({ top: 0 });
  }

  /** `from` — shu joydan (soniya) boshlash; bo'lmasa to'xtagan joydan. */
  function play(id: string, from?: number) {
    const book = byId(id);
    const el = audioRef.current;
    if (!book || !el) return;
    if (!book.audioUrl) {
      toast("Bu kitobning audiosi hali yuklanmagan");
      return;
    }
    if (el.dataset.book !== id) {
      stopCounting.current();
      const at = from ?? save.progress[id] ?? 0;
      const { index, offset } = locate(book, at);
      loadPart(el, book, index, offset);
      setLive({ id, playing: false, at, duration: book.audioSeconds, part: index, speed: save.speed, sleepUntil: null, sleepMinutes: null });
    }
    el.playbackRate = live?.speed ?? save.speed;
    void el.play().catch(() => toast.error("Ijro etib bo‘lmadi. Qayta bosing."));
    writeLibrarySave({ last: id });
  }

  function toggle(id: string) {
    const el = audioRef.current;
    if (el && el.dataset.book === id && !el.paused) el.pause();
    else play(id);
  }

  function seek(at: number) {
    const el = audioRef.current;
    const target = Math.max(0, active?.audioSeconds ? Math.min(at, active.audioSeconds) : at);
    if (!el || !active || el.dataset.book !== active.id) {
      if (active) writeLibrarySave({ progress: { ...save.progress, [active.id]: target } });
      return;
    }
    const { index, offset } = locate(active, target);
    if (index === Number(el.dataset.part || 0)) {
      el.currentTime = Math.max(0, Math.min(offset, el.duration || offset));
      return;
    }
    const wasPlaying = !el.paused;
    loadPart(el, active, index, offset);
    setLive((prev) => (prev ? { ...prev, at: target, part: index } : prev));
    if (wasPlaying) void el.play().catch(() => {});
  }

  /** Qismlar ro'yxatidan tanlangan qismni boshidan ijro etadi. */
  function jumpTo(book: Book, index: number) {
    const el = audioRef.current;
    if (el?.dataset.book === book.id) {
      seek(startOf(book, index));
      if (el.paused) play(book.id);
    } else play(book.id, startOf(book, index));
  }

  function cycleSpeed() {
    const current = live?.speed ?? save.speed;
    const next = SPEEDS[(SPEEDS.indexOf(current) + 1) % SPEEDS.length];
    if (audioRef.current) audioRef.current.playbackRate = next;
    setLive((prev) => (prev ? { ...prev, speed: next } : prev));
    writeLibrarySave({ speed: next });
  }

  function cycleSleep() {
    setLive((prev) => {
      if (!prev) return prev;
      const choices = [null, 15, 30, 45] as const;
      const pick = choices[(choices.indexOf(prev.sleepMinutes as (typeof choices)[number]) + 1) % choices.length];
      toast(pick ? `Uyqu taymeri: ${pick} daqiqa` : "Uyqu taymeri o‘chirildi");
      return { ...prev, sleepUntil: pick ? Date.now() + pick * 60000 : null, sleepMinutes: pick };
    });
  }

  const position = (book: Book) => (live?.id === book.id ? live.at : save.progress[book.id] ?? 0);
  const lengthOf = (book: Book) => (live?.id === book.id && live.duration ? live.duration : book.audioSeconds);
  const playingNow = (id: string) => Boolean(live?.playing && live.id === id);
  const ratioOf = (book: Book) => {
    const length = lengthOf(book);
    return length ? Math.min(100, (position(book) / length) * 100) : 0;
  };

  const text = query.trim().toLocaleLowerCase();
  const found = catalog.items.filter((b) => !text || `${b.title} ${b.author}`.toLocaleLowerCase().includes(text));
  const lastBook = byId(save.last);
  const savedCount = catalog.items.filter((b) => shelf.includes(b.id)).length;
  const finishedCount = catalog.items.filter((b) => save.finished.includes(b.id)).length;
  const listed = found.filter((b) =>
    filter === "saved" ? shelf.includes(b.id) : filter === "finished" ? save.finished.includes(b.id) : filter === "audio" ? Boolean(b.audioUrl || audioLinkOf(b)) : true,
  );
  const filters: { id: ShelfFilter; label: string; count?: number }[] = [
    { id: "all", label: "Barchasi" },
    { id: "saved", label: "Saqlangan", count: savedCount },
    { id: "finished", label: "Tugatilgan", count: finishedCount },
    { id: "audio", label: "Audio" },
  ];

  return (
    <div className="mobile-library">
      {screen === "catalog" && (
        <div className="lib-screen lib-catalog">
          <header className="lib-head lib-head-catalog">
            <div className="lib-title-row">
              <h1><button type="button" className="lib-home" onClick={showLibraryHome} title="Javon boshiga">Javonim</button></h1>
            </div>
            {editor && (
              <div className="lib-head-actions">
                <button type="button" className="lib-add" onClick={() => setEditing({ book: null })} aria-label="Kitob qo‘shish" title="Kitob qo‘shish">
                  <BookPlus size={19} /><span className="lib-wide">Kitob qo‘shish</span>
                </button>
              </div>
            )}
          </header>
          <ShelfStats
            book={catalog.items.find((b) => b.active) ?? null}
            page={page}
            total={total}
            streak={streak}
            listened={Object.values(save.listenedBooks).reduce((sum, seconds) => sum + seconds, 0)}
            finished={finishedCount}
            saved={savedCount}
            onOpen={openBook}
          />
          <label className="lib-search">
            <Search size={18} />
            <input value={query} placeholder="Kitob yoki muallif" aria-label="Kitob yoki muallif bo‘yicha qidirish" onChange={(event) => setQuery(event.target.value)} />
            {query && <button type="button" aria-label="Qidiruvni tozalash" onClick={() => setQuery("")}>×</button>}
          </label>
          <div className="lib-filters" role="group" aria-label="Javon bo‘limlari">
            {filters.map((item) => (
              <button key={item.id} type="button" aria-pressed={filter === item.id} className={filter === item.id ? "is-on" : undefined} onClick={() => setFilter(item.id)}>
                {item.label}
                {item.count ? <b>{item.count}</b> : null}
              </button>
            ))}
          </div>

          {filter === "all" && !query && lastBook && lastBook.audioUrl && (
            <section className="lib-continue">
              <div className="lib-section"><h2>Tinglashni davom ettirish</h2></div>
              <article>
                <Cover book={lastBook} size="sm" />
                <span>
                  <strong>{lastBook.title}</strong>
                  <small>{lastBook.author}</small>
                  <span className="lib-bar" aria-hidden="true"><i style={{ width: `${ratioOf(lastBook)}%` }} /></span>
                  <em>{clock(position(lastBook))} / {clock(lengthOf(lastBook))}</em>
                </span>
                <button type="button" className="lib-round" aria-label={playingNow(lastBook.id) ? "Pauza" : "Davom ettirish"} onClick={() => toggle(lastBook.id)}>
                  {playingNow(lastBook.id) ? <Pause size={18} /> : <Play size={18} />}
                </button>
              </article>
            </section>
          )}

          {catalog.loading ? (
            <p className="lib-empty">Kitoblar yuklanmoqda…</p>
          ) : filter === "saved" || filter === "finished" ? (
            <div className="lib-list">
              {listed.map((book) => (
                <article key={book.id} className="lib-row">
                  <button type="button" className="lib-row-main" onClick={() => openBook(book.id)}>
                    <Cover book={book} />
                    <span>
                      <strong>{book.title}</strong>
                      <small>{book.author}</small>
                      {book.audioUrl ? (
                        <>
                          <span className="lib-bar" aria-hidden="true"><i style={{ width: `${ratioOf(book)}%` }} /></span>
                          <em>{clock(position(book))} / {clock(lengthOf(book))}</em>
                        </>
                      ) : audioLinkOf(book) ? <em>{audioLinkOf(book)!.label} havolasi bor</em> : book.ebook ? <em>Elektron kitob</em> : <em>Audio hali yuklanmagan</em>}
                    </span>
                  </button>
                  {book.audioUrl && (
                    <button type="button" className="lib-round" aria-label={`${book.title}ni tinglash`} onClick={() => toggle(book.id)}>
                      {playingNow(book.id) ? <Pause size={16} /> : <Headphones size={16} />}
                    </button>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <BookGrid title={filter === "audio" ? "Tinglash mumkin" : "Kutubxona"} items={listed} onOpen={(id) => openBook(id)} />
          )}
          {!catalog.loading && !catalog.items.length && (
            <div className="lib-empty">
              <p>Hozircha kutubxonada kitob yo‘q.</p>
              {editor && <button type="button" className="button" onClick={() => setEditing({ book: null })}><Plus size={16} /> Birinchi kitobni qo‘shish</button>}
            </div>
          )}
          {!catalog.loading && catalog.items.length > 0 && !listed.length && (
            <p className="lib-empty">
              {text
                ? "Bu so‘rov bo‘yicha kitob topilmadi."
                : filter === "saved"
                  ? "Saqlangan kitob yo‘q. Kitob sahifasidagi xatcho‘p bilan qo‘shing."
                  : filter === "finished"
                    ? "Oxirigacha tinglangan kitoblar shu yerda ko‘rinadi."
                    : "Hozircha tinglash mumkin bo‘lgan kitob yo‘q."}
            </p>
          )}
        </div>
      )}

      {screen === "player" && active && (
        <div className="lib-screen lib-player">
          <header className="lib-head">
            <button type="button" aria-label="Orqaga" onClick={() => setScreen("catalog")}><ChevronLeft size={22} /></button>
            <h1>{!active.audioUrl && !audioLinkOf(active) && active.ebook ? "Elektron kitob" : "Audio kitob"}</h1>
            {editor && <button type="button" aria-label="Kitobni tahrirlash" onClick={() => setEditing({ book: active })}><Pencil size={17} /></button>}
            <button type="button" aria-label={shelf.includes(active.id) ? "Saqlangandan olish" : "Saqlash"} aria-pressed={shelf.includes(active.id)} onClick={() => onToggleSave(active.id)}>
              <Bookmark size={18} fill={shelf.includes(active.id) ? "currentColor" : "none"} />
            </button>
          </header>
          <div className="lib-player-side">
          <article className="lib-book-card">
            <div className="lib-book-top">
              <Cover book={active} size="hero" />
              <div className="lib-book-info">
                <h2>{active.title}</h2>
                <p className="lib-author">{active.author}</p>
                <BookFacts book={active} />
                {active.ebook?.source && <EbookSourceNote source={active.ebook.source} className="lib-source" />}
              </div>
            </div>
            {active.summary && <BookSummary key={active.id} text={active.summary} />}
          </article>
          {active.ebook && (
            <button type="button" className="button lib-read" onClick={() => setReading(active)}>
              <BookOpen size={18} /> Kitobni o‘qish
            </button>
          )}
          </div>
          <div className="lib-player-main">
          {active.audioUrl ? (
            <>
              <label className="lib-scrub">
                <span className="lib-sr">Joyini tanlash</span>
                <input type="range" min={0} max={Math.max(1, lengthOf(active))} step={1} value={Math.min(position(active), lengthOf(active))} onChange={(event) => seek(Number(event.target.value))} />
              </label>
              <div className="lib-times"><span>{clock(position(active))}</span><span>{clock(lengthOf(active))}</span></div>
              <p className="lib-listened">
                <Headphones size={15} />
                {save.listenedBooks[active.id] ? `Siz tingladingiz: ${listenedLabel(save.listenedBooks[active.id])}` : "Hali tinglanmagan"}
                {save.listenedDays[dayKey()] ? ` · bugun ${listenedLabel(save.listenedDays[dayKey()])}` : ""}
              </p>
              {active.tracks.length > 1 && (
                <p className="lib-part-now">
                  {(live?.id === active.id ? live.part : locate(active, position(active)).index) + 1}/{active.tracks.length}-qism
                  {active.tracks[live?.id === active.id ? live.part : locate(active, position(active)).index]?.title ? ` · ${active.tracks[live?.id === active.id ? live.part : locate(active, position(active)).index].title}` : ""}
                </p>
              )}
              <div className="lib-transport">
                <button type="button" aria-label="15 soniya orqaga" onClick={() => seek(position(active) - 15)}><SkipBack size={18} /><b>15</b></button>
                <button type="button" className="lib-play" aria-label={playingNow(active.id) ? "Pauza" : "Ijro"} onClick={() => toggle(active.id)}>
                  {playingNow(active.id) ? <Pause size={28} /> : <Play size={28} />}
                </button>
                <button type="button" aria-label="15 soniya oldinga" onClick={() => seek(position(active) + 15)}><SkipForward size={18} /><b>15</b></button>
              </div>
              <div className="lib-tools">
                <button type="button" onClick={cycleSpeed}><b>{live?.speed ?? save.speed}x</b><small>Tezlik</small></button>
                <button type="button" onClick={cycleSleep} disabled={live?.id !== active.id}><Moon size={16} /><small>{live?.sleepMinutes ? `${live.sleepMinutes} daq` : "Uyqu taymeri"}</small></button>
              </div>
            </>
          ) : audioLinkOf(active) ? (
            <div className="lib-link-card">
              <p className="lib-link-address">{audioLinkOf(active)!.label} · {audioLinkOf(active)!.display}</p>
              <ListenLink book={active} className="button lib-link-btn" />
            </div>
          ) : !active.ebook || editor ? (
            <p className="lib-empty">Bu kitobning audiosi hali yuklanmagan.{editor ? " Tahrirlash (qalam) tugmasi orqali qo‘shing." : ""}</p>
          ) : null}
          {active.tracks.length > 1 && (
            <section className="lib-parts" aria-label="Qismlar">
              <h3>Qismlar · {active.tracks.length}</h3>
              <ol>
                {active.tracks.map((track, index) => {
                  const current = (live?.id === active.id ? live.part : locate(active, position(active)).index) === index;
                  return (
                    <li key={track.id}>
                      <button
                        type="button"
                        className={current ? "is-on" : undefined}
                        aria-current={current || undefined}
                        onClick={() => jumpTo(active, index)}
                      >
                        <b>{index + 1}</b>
                        <span>{track.title || `${index + 1}-qism`}</span>
                        <small>{clock(track.seconds)}</small>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
          <BookComments key={active.id} bookId={active.id} viewer={viewer} />
          </div>
        </div>
      )}

      <BookEditor open={Boolean(editing)} book={editing?.book ?? null} onClose={() => setEditing(null)} />
      {reading && <EbookReader book={reading} onClose={() => setReading(null)} />}
    </div>
  );
}

/** Tinglangan vaqtni ixcham ko'rsatadi: «45 daq», «3,2 soat». */
function compactListened(seconds: number) {
  if (seconds >= 3600) return `${(seconds / 3600).toFixed(1).replace(".", ",")} soat`;
  return `${Math.floor(seconds / 60)} daq`;
}

/**
 * Javon tepasidagi ko'rsatkichlar: haftaning kitobi bo'yicha o'qilgan sahifalar, ketma-ket kunlar,
 * tinglangan vaqt, tugatilgan va saqlangan kitoblar. Faqat mavjud ma'lumotlar ko'rsatiladi.
 */
function ShelfStats({ book, page, total, streak, listened, finished, saved, onOpen }: { book: Book | null; page: number; total: number; streak: number; listened: number; finished: number; saved: number; onOpen: (id: string) => void }) {
  const read = Math.max(0, Math.min(page, total));
  return (
    <section className="lib-stats" aria-label="Mutolaa ko‘rsatkichlari">
      {/* Muqova va tugma faqat kompyuterda: telefonda karta ixcham qoladi (desktop.css). */}
      {book && <button type="button" className="lib-stats-cover lib-wide" tabIndex={-1} aria-hidden="true" onClick={() => onOpen(book.id)}><Cover book={book} size="hero" /></button>}
      <div className="lib-stats-top">
        <div className="lib-stats-goal">
          <p className="lib-stats-label">{total > 0 ? (book ? `Haftaning kitobi · ${book.title}` : "Haftaning kitobi") : "Mening javonim"}</p>
          {book && <p className="lib-stats-title lib-wide" aria-hidden="true">{book.title}</p>}
          {book?.author && <p className="lib-stats-author lib-wide">{book.author}</p>}
          {total > 0 && <p className="lib-stats-big">{read} <small>/ {total} bet</small></p>}
        </div>
        <span className="lib-stats-streak"><Flame size={14} aria-hidden="true" /> {streak} kun</span>
      </div>
      {total > 0 && (
        <span className="lib-stats-bar" role="progressbar" aria-label="Haftaning kitobi bo‘yicha o‘qilgani" aria-valuemin={0} aria-valuemax={total} aria-valuenow={read}>
          <i style={{ width: `${(read / total) * 100}%` }} />
        </span>
      )}
      <dl className="lib-stats-row">
        <div><dt>tinglangan</dt><dd>{compactListened(listened)}</dd></div>
        <div><dt>tugatilgan</dt><dd>{finished}</dd></div>
        <div><dt>saqlangan</dt><dd>{saved}</dd></div>
      </dl>
      {book && <button type="button" className="lib-stats-open lib-wide" onClick={() => onOpen(book.id)}>Kitobni ochish <ArrowRight size={17} aria-hidden="true" /></button>}
    </section>
  );
}

/** Kitoblar to'ri: muqova, nomi va muallifi; bosilganda kitob sahifasi ochiladi. */
function BookGrid({ title, items, onOpen }: { title: string; items: Book[]; onOpen: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <section className="lib-grid-wrap">
      <div className="lib-section"><h2>{title}</h2><span>{items.length} kitob</span></div>
      <ul className="lib-grid">
        {items.map((book) => (
          <li key={book.id}>
            <button type="button" className="lib-tile" onClick={() => onOpen(book.id)}>
              <Cover book={book} />
              <strong>{book.title}</strong>
              <small>{book.author}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Muqova: yuklangan rasm bo'lsa rasm, bo'lmasa kitob rangidan chizilgan gradient va nom.
 * Ranglar `coverTones` dan: kitobning o'z rangi ko'rinadi va nom har doim o'qiladi.
 */
export function Cover({ book, size = "md" }: { book: Book; size?: "sm" | "md" | "hero" }) {
  const tones = coverTones(book.color);
  const style = { "--cover-top": tones.top, "--cover-bottom": tones.bottom, "--cover-ink": tones.ink } as CSSProperties;
  return (
    <div className={`lib-cover lib-cover-${size}${book.coverUrl ? " has-image" : ""}`} style={style} aria-hidden="true">
      {book.coverUrl ? <img src={book.coverUrl} alt="" loading="lazy" /> : <span>{book.title}</span>}
    </div>
  );
}

/** Kitob ko'rsatkichlari: haftalik kitob, sahifalar, qismlar, uzunlik, elektron matn. */
function BookFacts({ book }: { book: Book }) {
  const facts: { key: string; text: string; accent?: boolean }[] = [];
  if (book.active) facts.push({ key: "week", text: "Haftaning kitobi", accent: true });
  if (book.pages > 0) facts.push({ key: "pages", text: `${book.pages} sahifa` });
  if (book.tracks.length > 1) facts.push({ key: "parts", text: `${book.tracks.length} qism` });
  if (book.audioSeconds > 0) facts.push({ key: "length", text: `Audio ${clock(book.audioSeconds)}` });
  if (book.ebook) facts.push({ key: "ebook", text: "Elektron matn" });
  if (!facts.length) return null;
  return (
    <ul className="lib-facts" aria-label="Kitob ma’lumotlari">
      {facts.map((fact) => (
        <li key={fact.key} className={fact.accent ? "is-accent" : undefined}>{fact.text}</li>
      ))}
    </ul>
  );
}

/** Kitob tavsifi: uzun bo'lsa qisqa ko'rinadi, «Batafsil» bilan to'liq ochiladi. */
function BookSummary({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const collapsible = text.length > 260;
  return (
    <section className="lib-about" aria-labelledby={headingId}>
      <h3 id={headingId}>Kitob haqida</h3>
      <p className={collapsible && !open ? "is-clamped" : undefined}>{text}</p>
      {collapsible && (
        <button type="button" className="lib-more" aria-expanded={open} onClick={() => setOpen((on) => !on)}>
          {open ? "Yig‘ish" : "Batafsil o‘qish"}
        </button>
      )}
    </section>
  );
}
