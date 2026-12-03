"use client";

/**
 * Viktorina oynalari — "Naqsh" uslubida: peshtoq (lojuvard koshin), tilla hoshiya, sakkiz qirrali yulduz,
 * ravoq tokcha va koshin chizig'i. Bu fayldagi komponentlar faqat ko'rinish: holat va amallar
 * `mobile-screens.tsx` da qoladi, bu yerga tayyor qiymatlar va callback'lar uzatiladi.
 */
import { useEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { notifyQuizzesChanged } from "@/lib/api/quiz-client";
import { WEEKDAYS, clock, countdown, countdownParts, dayMonth, useNow } from "./talk-format";
import { toast } from "sonner";
import { Copy, Link2, MessageCircle, Share2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Facebook, Telegram } from "./brand-icons";
import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import {
  ArrowRight,
  CalendarClock,
  ChevronLeft,
  Clock,
  KeyRound,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Radio,
  Square,
  Star,
  Trophy,
  UserRound,
  Users,
  Lock,
  RotateCcw,
} from "lucide-react";
import { QUIZ_SESSION_OPENS_BEFORE_MIN, isQuizSessionLive, quizSessionStatus } from "@/shared/contract";
import type { QuizSessionRef } from "./quiz-data";
import { uzDateTimeTashkent } from "./uz-date";

export type QuizMode = "live" | "solo";

const CODE_LENGTH = 6;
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
  /** live — boshlovchi o'yinni boshlagan; open — kirish ochiq (kutish xonasi); soon — keyingi vaqt. */
  live: { state: "live" | "open" | "soon"; when: string } | null;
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
            {live.state === "live" ? "Jonli o‘yin ketmoqda" : live.state === "open" ? "Kirish ochiq · kutish xonasi" : `Keyingisi: ${live.when}`}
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

/** Eng yaqin jonli viktorina: holat belgisi, vaqt, ishtirokchilar va qo'shilish tugmasi. */
/** Viktorinaning qisqa havolasi: `https://birilm.uz/q/<id>` (oldindan ko'rinish bilan). */
export function quizShortUrl(quizId: string): string {
  return `${window.location.origin}/q/${quizId.replace(/^qz_/, "")}`;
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
    const url = `${window.location.origin}/?xona=${code}`;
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

export function QuizLiveCard({
  cover,
  title,
  author,
  when,
  participants,
  open,
  countdown,
  code,
  staff,
  onJoin,
}: {
  cover: ReactNode;
  title: string;
  author: string;
  when: string;
  participants: number;
  open: boolean;
  countdown: string;
  /** Xona kodi — faqat admin/moderatorga keladi. */
  code: string | null;
  /** Admin/moderator: xonaga boshlovchi sifatida kiradi. */
  staff: boolean;
  onJoin: () => void;
}) {
  return (
    <article className={`qz-live naqsh-card${open ? " is-open" : ""}`} aria-labelledby="qz-live-title">
      <div className="qz-live-head">
        <span className={`qz-badge${open ? " is-live" : ""}`}>
          {open && <i aria-hidden="true" />}
          {open ? "Jonli" : "Kutilmoqda"}
        </span>
        <span className="qz-live-left">{open ? "Kirish ochiq" : countdown}</span>
      </div>
      <div className="qz-live-body">
        {cover}
        <div>
          <h2 id="qz-live-title">{title}</h2>
          <p className="qz-author">{author || "Viktorina"}</p>
          <p className="qz-meta">
            <span><Clock size={14} /> {when}</span>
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
      <button className="qz-gold" type="button" disabled={!open} onClick={onJoin}>
        {open ? <>{staff ? "Boshlovchi sifatida kirish" : "Qo‘shilish"} <ArrowRight size={18} /></> : <><CalendarClock size={18} /> Kirish {QUIZ_SESSION_OPENS_BEFORE_MIN} daqiqa oldin ochiladi</>}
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

/** Belgilangan vaqtgacha qolgan vaqt: katta raqamli hisoblagich (kun ko'rsatiladi, agar bo'lsa). */
function StartCountdown({ startsAt }: { startsAt: string }) {
  const now = useNow(1000);
  const parts = countdownParts(startsAt, now);
  const at = new Date(startsAt);
  const two = (n: number) => String(n).padStart(2, "0");
  const cells = [
    ...(parts.days > 0 ? [{ value: String(parts.days), label: "kun" }] : []),
    { value: two(parts.hours), label: "soat" },
    { value: two(parts.minutes), label: "daqiqa" },
    { value: two(parts.seconds), label: "soniya" },
  ];
  return (
    <div className="qz-countdown">
      <span className="qz-countdown-label">Boshlanishiga qoldi</span>
      <div className="qz-countdown-clock" role="timer" aria-label={`Boshlanishiga ${countdown(startsAt, now)}`}>
        {cells.map((cell) => (
          <span key={cell.label} className="qz-countdown-cell">
            <b>{cell.value}</b>
            <small>{cell.label}</small>
          </span>
        ))}
      </div>
      <span className="qz-countdown-when">
        <CalendarClock size={15} aria-hidden="true" /> {dayMonth(at)}, {WEEKDAYS[at.getDay()]}, soat {clock(at)}
      </span>
    </div>
  );
}

/** Boshlash oynasi: ravoq tokchadagi muqova, savol/vaqt/rekord va qoidalar. */
export function QuizIntro({
  cover,
  title,
  author,
  questions,
  minutes,
  best,
  live,
  sessions = [],
  soloAllowed = false,
  soloLocked,
  staff = false,
  onJoinLive,
  onShare,
  onStartNow,
  onEndLive,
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
  live: boolean;
  /** Belgilangan vaqtlar: eng yaqin kelajakdagisigacha hisoblagich, vaqt kelmaguncha mustaqil boshlash yopiq. */
  sessions?: QuizSessionRef[];
  /** Yakka (mustaqil) yechish hozir ochiq. */
  soloAllowed?: boolean;
  /** «Jamoaviy va yakka», lekin yakka hali yopiq: qachon ochilishi (admin vaqti bo'lsa). */
  soloLocked?: { opensAt: string | null };
  staff?: boolean;
  /** Jonli xonaga kirish (vaqt ochiq bo'lganda). */
  onJoinLive?: (sessionId: string) => void;
  onShare?: () => void;
  /** Admin/moderator: kutilayotgan vaqtni hamma uchun hozirga ko'chirish. */
  onStartNow?: (sessionId: string) => void;
  /** Admin/moderator: ochiq jonli sessiyani to'xtatish — kirish darhol yopiladi. `started` — o'yin boshlanganmi. */
  onEndLive?: (sessionId: string, started: boolean) => void;
  /** Viktorina natijalari tarixini ochadi (sessiyalar bo'yicha o'rinlar). */
  onResults?: () => void;
  /** Admin/moderator: viktorinani tahrirlash oynasi. */
  onEdit?: () => void;
  onStart: () => void;
}) {
  const now = useNow(1000);
  const byStart = [...sessions].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const upcoming = byStart.find((session) => Date.parse(session.startsAt) > now) ?? null;
  // Xona boshlanishdan 10 daqiqa oldin ochiladi va bir necha soat ochiq turadi.
  // O'yini tugagan (natijalar saqlangan) xona endi ochiq hisoblanmaydi: yakka yechish va «Qayta boshlash» chiqadi.
  const openRoom = byStart.find((session) => !session.finishedAt && quizSessionStatus(session.startsAt, now, session.endedAt) === "open") ?? null;
  const shown = openRoom ?? upcoming;
  // Kirish ochiq bo'lishi «jonli» degani emas: boshlovchi o'yinni boshlagandagina jonli.
  const liveRoom = openRoom ? isQuizSessionLive(openRoom, now) : false;
  const latest = byStart.at(-1) ?? null;

  // Kutayotganlar ro'yxatni vaqti-vaqti bilan yangilaydi: admin «Hozir boshlash» ni bossa, hamma ko'radi.
  const upcomingId = upcoming?.id ?? null;
  useEffect(() => {
    if (!upcomingId) return;
    const timer = window.setInterval(notifyQuizzesChanged, 30_000);
    return () => window.clearInterval(timer);
  }, [upcomingId]);


  return (
    <section className="qz-stage qz-intro" aria-labelledby="qz-intro-title">
      {onShare && (
        <button type="button" className="qz-intro-share" onClick={onShare} aria-label={`${title} viktorinasini ulashish`}>
          <Share2 size={17} />
        </button>
      )}
      <span className="qz-eyebrow">{live ? "Jonli viktorina" : soloAllowed ? "Mustaqil viktorina" : "Jamoaviy viktorina"}</span>
      {openRoom && (
        <span className={`qz-state-chip ${liveRoom ? "is-live" : "is-open"}`} role="status">
          <i aria-hidden="true" />{liveRoom ? "Jonli o‘yin ketmoqda" : "Kirish ochiq · boshlovchi kutilmoqda"}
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
      {upcoming && <StartCountdown startsAt={upcoming.startsAt} />}
      {staff && shown?.code && (
        <p className="qz-room-code qz-intro-code">
          <KeyRound size={15} /> Xona kodi
          <code aria-hidden="true">{shown.code}</code>
          <span className="sr-only">{shown.code.split("").join(" ")}</span>
          <span className="qz-intro-people"><Users size={14} /> {shown.participants ?? 0}</span>
        </p>
      )}
      {/* Asosiy amal — bitta keng tugma: kirish, hozir boshlash yoki yakka boshlash. */}
      {openRoom && onJoinLive ? (
        <button type="button" className="qz-gold qz-start" onClick={() => onJoinLive(openRoom.id)}>
          <Radio size={18} /> {staff ? "Boshlovchi sifatida kirish" : liveRoom ? "O‘yinga qo‘shilish" : "Kutish xonasiga kirish"}
        </button>
      ) : upcoming ? (onStartNow ? (
        <button type="button" className="qz-gold qz-start" onClick={() => onStartNow(upcoming.id)}>
          <Play size={18} /> Hozir boshlash
        </button>
      ) : (
        <button type="button" className="qz-gold qz-start" disabled>
          <Clock size={18} /> Boshlanish vaqti kutilmoqda
        </button>
      )) : soloAllowed ? (
        <button type="button" className="qz-gold qz-start" onClick={onStart}>
          <Play size={18} /> Boshlash
        </button>
      ) : null}

      {soloLocked && (
        <p className="qz-solo-lock">
          <Lock size={15} aria-hidden="true" />
          {soloLocked.opensAt && Date.parse(soloLocked.opensAt) > now
            ? <>Yakka yechish <b>{uzDateTimeTashkent(Date.parse(soloLocked.opensAt))}</b> dan yoki jamoaviy viktorinadan keyin ochiladi.</>
            : <>Yakka yechish jamoaviy viktorina o‘tgach ochiladi.</>}
        </p>
      )}
      {!soloAllowed && !soloLocked && !shown && <p className="qz-stage-sub">Jonli vaqt hali belgilanmagan.</p>}

      {/* Qo'shimcha amallar — yonma-yon ixcham tugmalar. */}
      {(() => {
        const actions = [
          staff && openRoom && onEndLive && { key: "end", icon: <Square size={18} />, label: "To‘xtatish", onClick: () => onEndLive(openRoom.id, Boolean(openRoom.startedAt)) },
          // Qayta ochish faqat xona yopiq bo'lganda: o'yin ketayotganda bosilsa, jonli holat buzilardi.
          staff && latest && !upcoming && !openRoom && onStartNow && { key: "restart", icon: <RotateCcw size={18} />, label: "Qayta boshlash", onClick: () => onStartNow(latest.id) },
          staff && onEdit && { key: "edit", icon: <Pencil size={18} />, label: "Tuzatish", onClick: onEdit },
          onResults && { key: "results", icon: <ListChecks size={18} />, label: "Natijalar", onClick: onResults },
        ].filter((a): a is { key: string; icon: React.JSX.Element; label: string; onClick: () => void } => Boolean(a));
        return actions.length > 0 && (
          <div className="qz-actions" style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}>
            {actions.map((a) => (
              <button key={a.key} type="button" className="qz-action" onClick={a.onClick}>
                {a.icon}<span>{a.label}</span>
              </button>
            ))}
          </div>
        );
      })()}
    </section>
  );
}
