"use client";

/**
 * Viktorina oynalari — "Naqsh" uslubida: peshtoq (lojuvard koshin), tilla hoshiya, sakkiz qirrali yulduz,
 * ravoq tokcha va koshin chizig'i. Bu fayldagi komponentlar faqat ko'rinish: holat va amallar
 * `mobile-screens.tsx` va `quiz-play.tsx` da qoladi, bu yerga tayyor qiymatlar va callback'lar uzatiladi.
 */
import { useEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { siteOrigin } from "@/lib/api/config";
import { notifyQuizzesChanged } from "@/lib/api/quiz-client";
import { toast } from "sonner";
import { Copy, Link2, MessageCircle, Share2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Facebook, Telegram } from "./brand-icons";
import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import {
  ArrowRight,
  ChevronLeft,
  Clock,
  Globe,
  KeyRound,
  ListChecks,
  Lock,
  Pencil,
  Play,
  Plus,
  Radio,
  Square,
  Star,
  Trophy,
  UserRound,
  Users,
} from "lucide-react";
import type { QuizSessionRef } from "./quiz-data";

export type QuizMode = "live" | "solo";

const CODE_LENGTH = 6;
/** Xona yangilanishini kuzatuvchilar uchun ro'yxat davriy yangilanadi (boshlovchi o'yinni boshlashi ko'rinsin). */
const ROOM_REFRESH_MS = 15_000;

/** Sakkiz qirrali yulduz medalyoni (rub el-hizb): tashqi qatlam tilla, ichkisi lojuvard. */
export function StarMedal({ children, size = "md" }: { children: ReactNode; size?: "sm" | "md" }) {
  return (
    <span className={`qz-medal qz-medal-${size}`} aria-hidden="true">
      <span>
        <span>{children}</span>
      </span>
    </span>
  );
}

/** Bosh sahifadagi «Viktorinalar» kartasi. `count` — yuklanayotganda null. */
export function QuizEntry({
  count,
  live,
  onOpen,
}: {
  count: number | null;
  /** live — jonli o'yin ketmoqda; open — xona ochiq, boshlovchi hali boshlamagan. */
  live: { state: "live" | "open" } | null;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="qz-entry" onClick={onOpen}>
      <StarMedal>
        <Trophy size={24} />
      </StarMedal>
      <span className="qz-entry-copy">
        <span className="qz-eyebrow">Bilim bellashuvi</span>
        <strong>Viktorinalar</strong>
        <small>{count ? `${count} ta viktorina · ` : ""}Bilimingizni sinang</small>
        {live && (
          <span className={`qz-entry-live is-${live.state}`}>
            <i aria-hidden="true" />
            {live.state === "live" ? "Jonli o‘yin ketmoqda" : "Xona ochiq · kutish xonasi"}
          </span>
        )}
      </span>
      <span className="qz-entry-go" aria-hidden="true">
        <ArrowRight size={20} />
      </span>
    </button>
  );
}

const MODES: { id: QuizMode; label: string; icon: ReactNode }[] = [
  { id: "live", label: "Jonli", icon: <Radio size={17} /> },
  { id: "solo", label: "Mustaqil", icon: <UserRound size={17} /> },
];

/** Viktorinalar sahifasi boshi: peshtoq foni, qisqa statistika va rejim tablari (panel id: `qz-panel`). */
export function QuizHero({
  mode,
  onMode,
  onBack,
  stats,
}: {
  mode: QuizMode;
  onMode: (mode: QuizMode) => void;
  onBack: () => void;
  stats: { count: number; solved: number; best: number | null };
}) {
  const tabs = useRef<Partial<Record<QuizMode, HTMLButtonElement | null>>>({});

  // Tablar uchun klaviatura: chap/o'ng o'q, Home/End (WAI-ARIA tabs namunasi).
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = MODES.findIndex((item) => item.id === mode);
    const next =
      event.key === "ArrowRight" ? MODES[(index + 1) % MODES.length]
      : event.key === "ArrowLeft" ? MODES[(index - 1 + MODES.length) % MODES.length]
      : event.key === "Home" ? MODES[0]
      : event.key === "End" ? MODES[MODES.length - 1]
      : null;
    if (!next) return;
    event.preventDefault();
    onMode(next.id);
    tabs.current[next.id]?.focus();
  }

  return (
    <section className="qz-hero" aria-labelledby="qz-hero-title">
      <div className="qz-hero-top">
        <button type="button" className="qz-round" aria-label="Orqaga" onClick={onBack}>
          <ChevronLeft size={22} />
        </button>
        <span className="qz-eyebrow">Bilim bellashuvi</span>
      </div>
      <h1 id="qz-hero-title">Viktorinalar</h1>
      <p className="qz-hero-sub">Kitoblar bo‘yicha savollar — jonli bellashuvda yoki o‘z tezligingizda.</p>
      <dl className="qz-stats">
        <div>
          <dt>Viktorina</dt>
          <dd>{stats.count}</dd>
        </div>
        <div>
          <dt>Yechilgan</dt>
          <dd>{stats.solved}</dd>
        </div>
        <div>
          <dt>Eng yaxshi</dt>
          <dd>{stats.best ?? "—"}</dd>
        </div>
      </dl>
      <div className="qz-tabs" role="tablist" aria-label="Viktorina turlari" onKeyDown={onKeyDown}>
        {MODES.map((item) => (
          <button
            key={item.id}
            ref={(node) => { tabs.current[item.id] = node; }}
            id={`qz-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            aria-controls="qz-panel"
            tabIndex={mode === item.id ? 0 : -1}
            onClick={() => onMode(item.id)}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Viktorinaning qisqa havolasi: `https://birilm.uz/q/<id>` (oldindan ko'rinish bilan). */
export function quizShortUrl(quizId: string): string {
  return `${siteOrigin()}/q/${quizId.replace(/^qz_/, "")}`;
}

/** Ulashish oynasi: Telegram, WhatsApp, Facebook, nusxalash va (telefonda) boshqa ilovalar. */
export function ShareSheet({ open, onOpenChange, title, url }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; url: string }) {
  const text = `«${title}» viktorinasi — Bir Ilm`;
  const enc = encodeURIComponent;
  const targets = [
    { id: "tg", name: "Telegram", href: `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`, icon: <Telegram size={22} /> },
    { id: "wa", name: "WhatsApp", href: `https://wa.me/?text=${enc(`${text}\n${url}`)}`, icon: <MessageCircle size={22} /> },
    { id: "fb", name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`, icon: <Facebook size={22} /> },
  ];
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Havola nusxalandi");
    } catch {
      toast.error("Nusxalab bo‘lmadi — havolani qo‘lda belgilang");
    }
  }

  async function more() {
    try {
      await navigator.share({ title: text, url });
    } catch {
      // Foydalanuvchi bekor qildi.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="qz-sheet">
        <DialogTitle>Ulashish</DialogTitle>
        <DialogDescription>{title}</DialogDescription>
        <div className="qz-sheet-targets">
          {targets.map((target) => (
            <a key={target.id} className={`qz-sheet-target is-${target.id}`} href={target.href} target="_blank" rel="noopener noreferrer">
              <span className="qz-sheet-icon" aria-hidden="true">{target.icon}</span>
              {target.name}
            </a>
          ))}
          <button type="button" className="qz-sheet-target is-copy" onClick={copy}>
            <span className="qz-sheet-icon" aria-hidden="true"><Link2 size={22} /></span>
            Nusxalash
          </button>
          {canShare && (
            <button type="button" className="qz-sheet-target is-more" onClick={more}>
              <span className="qz-sheet-icon" aria-hidden="true"><Share2 size={22} /></span>
              Boshqa
            </button>
          )}
        </div>
        <div className="qz-sheet-link">
          <span>{url.replace(/^https?:\/\//, "")}</span>
          <button type="button" onClick={copy} aria-label="Havolani nusxalash"><Copy size={16} /></button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Xona havolasi: `?xona=КОД` — ochgan o'yinchi kodni avtomatik oladi. Telefonda ulashish oynasi, aks holda nusxalanadi. */
function ShareRoomLink({ code }: { code: string }) {
  async function share() {
    const url = `${siteOrigin()}/?xona=${code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Jonli viktorina", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Havola nusxalandi");
    } catch {
      // Foydalanuvchi ulashishni bekor qildi yoki nusxalash ruxsat etilmagan.
    }
  }
  return (
    <button type="button" className="qz-share" onClick={share}>
      <Link2 size={15} aria-hidden="true" /> Havolani ulashish
    </button>
  );
}

/** Jamoaviy xona kartasi (ro'yxat). `state`: lobby — xona ochiq, o'yin hali boshlanmagan; live — o'yin ketmoqda. */
export function QuizLiveCard({
  cover,
  title,
  author,
  participants,
  state,
  code,
  staff,
  onJoin,
}: {
  cover: ReactNode;
  title: string;
  author: string;
  participants: number;
  state: "lobby" | "live";
  /** Xona kodi — faqat admin/moderatorga keladi. */
  code: string | null;
  /** Admin/moderator: xonaga boshlovchi sifatida kiradi. */
  staff: boolean;
  onJoin: () => void;
}) {
  const live = state === "live";
  return (
    <article className={`qz-live naqsh-card${live ? " is-open" : ""}`} aria-labelledby="qz-live-title">
      <div className="qz-live-head">
        <span className={`qz-badge${live ? " is-live" : ""}`}>
          {live && <i aria-hidden="true" />}
          {live ? "Jonli" : "Kutilmoqda"}
        </span>
        <span className="qz-live-left">{live ? "O‘yin ketmoqda" : "Xona ochiq"}</span>
      </div>
      <div className="qz-live-body">
        {cover}
        <div>
          <h2 id="qz-live-title">{title}</h2>
          <p className="qz-author">{author || "Viktorina"}</p>
          <p className="qz-meta">
            <span><Users size={14} /> {participants} ishtirokchi</span>
          </p>
        </div>
      </div>
      {code && (
        <p className="qz-room-code">
          <KeyRound size={15} /> Xona kodi
          <code aria-hidden="true">{code}</code>
          <span className="sr-only">{code.split("").join(" ")}</span>
        </p>
      )}
      {code && <ShareRoomLink code={code} />}
      <button className="qz-gold" type="button" onClick={onJoin}>
        {staff ? "Boshlovchi sifatida kirish" : live ? "O‘yinga qo‘shilish" : "Kutish xonasiga kirish"} <ArrowRight size={18} />
      </button>
    </article>
  );
}

/** Bo'sh holat: medalyon, sarlavha va izoh. */
export function QuizEmpty({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="qz-empty">
      <StarMedal size="sm">{icon}</StarMedal>
      <p>
        <strong>{title}</strong>
        <span>{text}</span>
      </p>
    </div>
  );
}

/** Xona kodi: 6 ta katak (yopishtirilgan matndan faqat raqamlar olinadi). */
export function QuizCodeForm({
  code,
  busy,
  onCode,
  onSubmit,
}: {
  code: string;
  busy: boolean;
  onCode: (code: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <form className="qz-code" onSubmit={onSubmit}>
      <div className="qz-code-head">
        <StarMedal size="sm">
          <KeyRound size={17} />
        </StarMedal>
        <div>
          <label htmlFor="room-code">Xona kodi bilan qo‘shilish</label>
          <p id="room-code-hint">Boshlovchi bergan {CODE_LENGTH} xonali kodni kiriting</p>
        </div>
      </div>
      <div className="qz-code-row">
        <OTPInput
          id="room-code"
          maxLength={CODE_LENGTH}
          value={code}
          onChange={onCode}
          pattern={REGEXP_ONLY_DIGITS}
          pasteTransformer={(pasted) => pasted.replace(/\D/g, "").slice(0, CODE_LENGTH)}
          inputMode="numeric"
          autoComplete="off"
          aria-describedby="room-code-hint"
          pushPasswordManagerStrategy="none"
          containerClassName="qz-code-slots"
          render={({ slots }) =>
            slots.map((slot, index) => (
              <span key={index} className="qz-slot-cell">
                {index === CODE_LENGTH / 2 && <span className="qz-slot-sep" aria-hidden="true" />}
                <span className={`qz-slot${slot.isActive ? " is-active" : ""}${slot.char ? " is-filled" : ""}`}>
                  {slot.char ?? (slot.hasFakeCaret ? <span className="qz-caret" /> : <span className="qz-slot-dot" />)}
                </span>
              </span>
            ))
          }
        />
        <button type="submit" className="qz-code-go" aria-label="Xonaga qo‘shilish" disabled={busy}>
          <ArrowRight size={20} />
        </button>
      </div>
    </form>
  );
}

/** Admin/moderator uchun «Viktorina qo'shish». */
export function QuizAddButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="qz-add" type="button" onClick={onClick}>
      <span className="qz-add-icon" aria-hidden="true"><Plus size={14} /></span>
      Viktorina qo‘shish
    </button>
  );
}

/** «O'zingizni sinang» ro'yxatidagi viktorina kartasi. */
export function QuizCard({
  cover,
  title,
  author,
  questions,
  minutes,
  best,
  onStart,
  onEdit,
  onShare,
}: {
  cover: ReactNode;
  title: string;
  author: string;
  questions: number;
  minutes: number;
  best: number | null;
  onStart: () => void;
  onEdit?: () => void;
  /** Ulashish oynasini ochadi (ikonka kartaning yuqori o'ng burchagida). */
  onShare?: () => void;
}) {
  const actions = Number(Boolean(onEdit)) + Number(Boolean(onShare));
  return (
    <div className={`qz-card-wrap${actions ? " has-edit" : ""}${actions === 2 ? " has-two" : ""}`}>
      <button className="qz-card" type="button" onClick={onStart}>
        {cover}
        <span className="qz-card-body">
          <strong>{title}</strong>
          {author && <em>{author}</em>}
          <span className="qz-chips">
            <span><ListChecks size={13} /> {questions} savol</span>
            <span><Clock size={13} /> {minutes} daqiqa</span>
            {best != null ? (
              <span className="qz-best">
                <Star size={12} /> <span className="sr-only">Eng yaxshi natija:</span>{best}<span className="sr-only"> ball</span>
              </span>
            ) : (
              <span className="qz-new">Yangi</span>
            )}
          </span>
        </span>
        <span className="qz-card-go" aria-hidden="true"><Play size={14} /></span>
      </button>
      {actions > 0 && (
        <span className="qz-card-actions">
          {onShare && (
            <button className="qz-card-edit" type="button" aria-label={`${title} viktorinasini ulashish`} onClick={onShare}>
              <Share2 size={15} />
            </button>
          )}
          {onEdit && (
            <button className="qz-card-edit" type="button" aria-label={`${title} viktorinasini tahrirlash`} onClick={onEdit}>
              <Pencil size={15} />
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** Yuklanish paytidagi kulrang karta. */
export function QuizCardSkeleton() {
  return (
    <div className="qz-card qz-card-skeleton" aria-hidden="true">
      <span />
      <span><i /><i /><i /></span>
    </div>
  );
}

type QuizAction = { key: string; icon: React.JSX.Element; label: string; onClick: () => void; disabled?: boolean };

/**
 * Viktorina sahifasi: holat (ochiq xona, ommaga ochiqlik), kirish va boshqaruv amallari.
 * Xona ochish va yopish vaqtga bog'liq emas: boshlovchi xonani ochadi, moderator yopadi.
 */
export function QuizIntro({
  cover,
  title,
  author,
  questions,
  minutes,
  best,
  sessions = [],
  isPublic = false,
  teamDone = false,
  soloAllowed = false,
  soloLocked = false,
  staff = false,
  onJoinLive,
  onOpenRoom,
  onCloseRoom,
  onTogglePublic,
  onShare,
  onResults,
  onEdit,
  onStart,
}: {
  cover: ReactNode;
  title: string;
  author: string;
  questions: number;
  minutes: number;
  best: number | null;
  /** Xonalar (ochilish vaqti yo'q). Kod faqat boshqaruvchiga keladi. */
  sessions?: QuizSessionRef[];
  /** Ommaga ochiqmi (yaratuvchi belgilagan). */
  isPublic?: boolean;
  /** Kamida bitta jamoaviy o'yin tugagan (ommaga ochish shuning bilan mumkin). */
  teamDone?: boolean;
  /** Yakka yechish hozir ochiq. */
  soloAllowed?: boolean;
  /** Yakka yechish jamoaviy o'yin tugagach ochiladi. */
  soloLocked?: boolean;
  staff?: boolean;
  /** Xonaga kirish (ishtirokchi yoki boshlovchi). */
  onJoinLive?: (sessionId: string) => void;
  /** Boshlovchi: yangi xona ochadi. */
  onOpenRoom?: () => void;
  /** Boshlovchi/moderator: ochiq xonani yopadi — yangi kirish darhol yopiladi. */
  onCloseRoom?: (sessionId: string) => void;
  /** Boshlovchi/moderator: ommaga ochadi yoki yopadi. */
  onTogglePublic?: () => void;
  onShare?: () => void;
  /** Viktorina natijalari tarixini ochadi. */
  onResults?: () => void;
  /** Admin/moderator: viktorinani tahrirlash oynasi. */
  onEdit?: () => void;
  onStart: () => void;
}) {
  // Ochiq xona: yopilmagan eng so'nggi xona (server bir vaqtda faqat bittasini ochadi).
  const openRoom = sessions.find((session) => session.state !== "ended") ?? null;
  const openRoomId = openRoom?.id ?? null;

  // Xona holati (boshlovchi o'yinni boshlashi) kuzatuvchilarga ham yetsin: ro'yxat davriy yangilanadi.
  useEffect(() => {
    if (!openRoomId) return;
    const timer = window.setInterval(notifyQuizzesChanged, ROOM_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [openRoomId]);

  const roomLive = openRoom?.state === "live";

  // Asosiy amal — bitta keng tugma: xonaga kirish, xona ochish yoki yakka boshlash.
  const primary = openRoom && onJoinLive ? (
    <button type="button" className="qz-gold qz-start" onClick={() => onJoinLive(openRoom.id)}>
      <Radio size={18} /> {staff ? "Boshlovchi sifatida kirish" : roomLive ? "O‘yinga qo‘shilish" : "Kutish xonasiga kirish"}
    </button>
  ) : staff && onOpenRoom ? (
    <button type="button" className="qz-gold qz-start" onClick={onOpenRoom}>
      <Plus size={18} /> Xona ochish
    </button>
  ) : soloAllowed ? (
    <button type="button" className="qz-gold qz-start" onClick={onStart}>
      <Play size={18} /> Boshlash
    </button>
  ) : null;

  const actions: QuizAction[] = [
    staff && openRoom && onCloseRoom && { key: "close", icon: <Square size={18} />, label: "Xonani yopish", onClick: () => onCloseRoom(openRoom.id) },
    staff && onTogglePublic && { key: "publish", icon: <Globe size={18} />, label: isPublic ? "Ommaga yopish" : "Ommaga ochish", onClick: onTogglePublic, disabled: !isPublic && !teamDone },
    staff && onEdit && { key: "edit", icon: <Pencil size={18} />, label: "Tuzatish", onClick: onEdit },
    soloAllowed && openRoom && { key: "solo", icon: <UserRound size={18} />, label: "Yakka", onClick: onStart },
    onResults && { key: "results", icon: <ListChecks size={18} />, label: "Natijalar", onClick: onResults },
  ].filter((a): a is QuizAction => Boolean(a));

  return (
    <section className="qz-stage qz-intro" aria-labelledby="qz-intro-title">
      {onShare && (
        <button type="button" className="qz-intro-share" onClick={onShare} aria-label={`${title} viktorinasini ulashish`}>
          <Share2 size={17} />
        </button>
      )}
      <span className="qz-eyebrow">{openRoom ? "Jamoaviy viktorina" : soloAllowed ? "Mustaqil viktorina" : "Jamoaviy viktorina"}</span>
      {openRoom && (
        <span className={`qz-state-chip ${roomLive ? "is-live" : "is-open"}`} role="status">
          <i aria-hidden="true" />{roomLive ? "Jonli o‘yin ketmoqda" : "Xona ochiq · boshlovchi kutilmoqda"}
        </span>
      )}
      <div className="qz-niche">{cover}</div>
      <h2 id="qz-intro-title">{title}</h2>
      {author && <p className="qz-stage-sub">{author}</p>}
      <ul className="qz-facts">
        <li><ListChecks size={18} /><b>{questions}</b><span>savol</span></li>
        <li><Clock size={18} /><b>~{minutes}</b><span>daqiqa</span></li>
        <li><Trophy size={18} /><b>{best ?? "—"}</b><span>eng yaxshi</span></li>
      </ul>
      {staff && openRoom?.code && (
        <p className="qz-room-code qz-intro-code">
          <KeyRound size={15} /> Xona kodi
          <code aria-hidden="true">{openRoom.code}</code>
          <span className="sr-only">{openRoom.code.split("").join(" ")}</span>
          <span className="qz-intro-people"><Users size={14} /> {openRoom.participants}</span>
        </p>
      )}
      {primary}

      {soloLocked && !soloAllowed && (
        <p className="qz-solo-lock">
          <Lock size={15} aria-hidden="true" /> Yakka yechish jamoaviy o‘yin tugagach ochiladi.
        </p>
      )}
      {staff && !isPublic && !teamDone && (
        <p className="qz-solo-lock">
          <Lock size={15} aria-hidden="true" /> Ommaga ochish uchun avval jamoaviy o‘yin tugallanishi kerak.
        </p>
      )}
      {!primary && !soloLocked && !staff && <p className="qz-stage-sub">Hozircha ochiq xona yo‘q.</p>}

      {actions.length > 0 && (
        <div className="qz-actions" style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}>
          {actions.map((a) => (
            <button key={a.key} type="button" className="qz-action" onClick={a.onClick} disabled={a.disabled}>
              {a.icon}<span>{a.label}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
