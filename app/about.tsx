"use client";

import { DonationDialog, useDonationAvailable } from "./donation";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { ArrowRight, ChevronRight, Globe, HeartHandshake, Play } from "lucide-react";
import { absoluteUrl, siteOrigin } from "@/lib/api/config";
import { ABOUT_PATH } from "@/lib/app-link";
import { useViewer } from "@/lib/api/roles-client";
import { useAbout, useTeam } from "@/lib/api/site-client";
import { resolveAboutVideo, teamProfileUrl, videoEmbedUrl, videoThumbnail, websiteLabel, type TeamMember } from "@/shared/contract";
import { SESSION, computeJourney, formatCountdown, formatSpan, type Journey } from "@/shared/journey";
import AboutSettings from "./about-settings";
import JourneyShelfPage from "./journey-shelf";
import { useInnerHeader } from "./inner-header";
import { Facebook, Instagram, Telegram, YouTube } from "./brand-icons";
import SocialLinks from "./social-links";
import TeamAvatarArt from "./team-avatar";
import { StarMedal } from "./quiz-ui";
import { useNow } from "./talk-format";
import { uzDays, uzMonths } from "./uz-date";

const groupDigits = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** Hisob daqiqa aniqligida: har 30 soniyada tekshiriladi, daqiqa almashsagina qayta hisoblanadi. */
export function useJourney() {
  const { value: about, loading } = useAbout();
  const minute = Math.floor(useNow(30_000) / 60_000) * 60_000;
  const { number, date } = about.anchor;
  const journey = useMemo(() => computeJourney({ number, date }, minute), [number, date, minute]);
  return { journey, about, loading, now: minute };
}

function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const origin = from.current;
    const duration = reduce ? 0 : 900;
    const startedAt = performance.now();
    let frame = 0;
    const step = (time: number) => {
      const progress = duration ? Math.min(1, (time - startedAt) / duration) : 1;
      const current = Math.round(origin + (value - origin) * (1 - (1 - progress) ** 3));
      from.current = current;
      setShown(current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <>
      <span aria-hidden="true">{groupDigits(shown)}</span>
      <span className="sr-only">{value}</span>
    </>
  );
}

/** Tanishtiruv videosi. Telefonda u birinchi ekranni to'liq egallaydi, ustida qisqa yozuv turadi. */
function IntroVideo({ url, loading, caption }: { url: string; loading: boolean; caption: { title: string; sub: string } }) {
  const video = useMemo(() => resolveAboutVideo(url), [url]);
  const [playing, setPlaying] = useState(false);
  if (loading) return <figure className="ab-video is-portrait is-loading" aria-hidden="true" />;
  if (!video) return null;

  const portrait = video.kind === "file" || /\/(shorts|reel)\//.test(video.url);
  const poster = video.kind === "file" ? video.poster : videoThumbnail(video);
  const frame = `ab-video${portrait ? " is-portrait" : ""}`;

  if (playing) {
    return (
      <figure className={frame}>
        {video.kind === "file" ? (
          <video src={absoluteUrl(video.src)} poster={poster ? absoluteUrl(poster) : undefined} controls autoPlay playsInline aria-label="Bir Ilm tanishtiruv videosi" />
        ) : (
          <iframe src={videoEmbedUrl(video)} title="Bir Ilm tanishtiruv videosi" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        )}
      </figure>
    );
  }
  return (
    <figure className={frame}>
      <button type="button" className="ab-video-cover" onClick={() => setPlaying(true)} aria-label="Tanishtiruv videosini ijro etish">
        {poster && <img src={absoluteUrl(poster)} alt="" loading="lazy" />}
        <span className="ab-video-play"><StarMedal><Play size={24} /></StarMedal></span>
        <span className="ab-video-caption">
          <strong>{caption.title}</strong>
          <small>{caption.sub}</small>
        </span>
      </button>
    </figure>
  );
}

function localTimeLine(at: number): string | null {
  const local = new Date(at);
  const offset = local.getTimezoneOffset();
  // Toshkent (UTC+5) va Seul (UTC+9) uchun takror ko'rsatilmaydi.
  if (offset === -300 || offset === -540) return null;
  const time = `${String(local.getHours()).padStart(2, "0")}:${String(local.getMinutes()).padStart(2, "0")}`;
  return `Sizda: ${uzDays[local.getDay()].toLowerCase()}, ${time}`;
}

/** Element ekranga birinchi marta kirganda true bo'ladi (animatsiya bir marta o'ynaydi). */
function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || seen) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setSeen(true);
        observer.disconnect();
      }
    }, { threshold: 0.2 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

/** Yillar ustunlari: har yil oxiridagi jami kitoblar, rang yildan-yilga to'yinib boradi. */
function Growth({ journey }: { journey: Journey }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const { growth } = journey;
  const peak = Math.max(1, ...growth.map((year) => year.total + year.planned));

  return (
    <div ref={ref} className={`ab-growth${seen ? " is-visible" : ""}`}>
      <div className="ab-growth-chart">
        <ol className="ab-steps" aria-label="Yillar bo‘yicha o‘sish">
          {growth.map((year, index) => {
            const current = index === growth.length - 1 && year.planned > 0;
            const vars = { "--f": year.total / peak, "--g": year.planned / peak, "--i": index } as CSSProperties;
            return (
              <li key={year.year} className={`ab-step stage-${year.stage}${current ? " is-current" : ""}`} style={vars}>
                <div className="ab-step-plot">
                  <span className="ab-step-head"><strong>{year.total}</strong></span>
                  {year.planned > 0 && <span className="ab-step-ghost" aria-hidden="true" />}
                  <span className="ab-step-bar" aria-hidden="true" />
                </div>
                <span className="ab-step-year">{year.year}</span>
                <span className="sr-only">{`${year.year}-yil: ${year.held} ta kitob, jami ${year.total}${year.planned ? `, yana ${year.planned} ta rejada` : ""}`}</span>
              </li>
            );
          })}
        </ol>
      </div>

    </div>
  );
}

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase()).join("") || "B";

/** Ijtimoiy tarmoqlar va shaxsiy veb-sayt — bir xil dumaloq belgilar. Havolalar serverda tekshirilgan, faqat https. */
function MemberLinks({ member }: { member: TeamMember }) {
  const socials = [
    member.telegram && { key: "telegram", label: "Telegram", href: teamProfileUrl("telegram", member.telegram), Icon: Telegram },
    member.instagram && { key: "instagram", label: "Instagram", href: teamProfileUrl("instagram", member.instagram), Icon: Instagram },
    member.youtube && { key: "youtube", label: "YouTube", href: member.youtube, Icon: YouTube },
    member.facebook && { key: "facebook", label: "Facebook", href: member.facebook, Icon: Facebook },
    member.website && { key: "website", label: `Veb-sayt: ${websiteLabel(member.website)}`, href: member.website, Icon: Globe },
  ].filter((item) => !!item);
  if (!socials.length) return null;
  return (
    <div className="ab-member-links">
      {socials.map(({ key, label, href, Icon }) => (
        <a key={key} className={`is-${key}`} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${member.name} — ${label}`} title={label}>
          <Icon size={17} />
        </a>
      ))}
    </div>
  );
}

function TeamCard({ member }: { member: TeamMember }) {
  const [broken, setBroken] = useState(false);
  return (
    <li className="ab-member">
      <div className="ab-member-media">
        {member.photoUrl && !broken ? (
          <img src={absoluteUrl(member.photoUrl)} alt={member.name} loading="lazy" onError={() => setBroken(true)} />
        ) : member.avatar ? (
          <TeamAvatarArt kind={member.avatar} className="ab-member-avatar" />
        ) : (
          <span className="ab-member-initials" aria-hidden="true">{initials(member.name)}</span>
        )}
        <div className="ab-member-caption">
          <h3>{member.name}</h3>
          {member.role && <span>{member.role}</span>}
        </div>
      </div>
      {member.bio && <p className="ab-member-bio">{member.bio}</p>}
      <MemberLinks member={member} />
    </li>
  );
}

/** Sobiq a'zo: ixcham gorizontal karta (rasm/avatar, ism, lavozim va davr, qisqa ma'lumot, havolalar). */
/** Kichik yuz: rasm, tayyor avatar yoki bosh harflar. */
function MemberFace({ member, alt }: { member: TeamMember; alt: string }) {
  const [broken, setBroken] = useState(false);
  if (member.photoUrl && !broken) return <img src={absoluteUrl(member.photoUrl)} alt={alt} loading="lazy" onError={() => setBroken(true)} />;
  if (member.avatar) return <TeamAvatarArt kind={member.avatar} />;
  return <span aria-hidden="true">{initials(member.name)}</span>;
}

function AlumniCard({ member }: { member: TeamMember }) {
  const meta = [member.role, member.period].filter(Boolean);
  return (
    <li className="ab-alumnus">
      <span className="ab-alumnus-photo"><MemberFace member={member} alt={member.name} /></span>
      <div className="ab-alumnus-body">
        <h4>{member.name}</h4>
        {meta.length > 0 && <p className="ab-alumnus-meta">{meta.join(" · ")}</p>}
        {member.bio && <p className="ab-alumnus-bio">{member.bio}</p>}
        <MemberLinks member={member} />
      </div>
    </li>
  );
}

/**
 * Jamoa kartalari. Kompyuterda — to'r, telefonda — har biri bitta katta karta, barmoq bilan suriladi
 * (CSS scroll-snap); pastdagi nuqtalar joriy kartani ko'rsatadi va bosilganda o'shanga o'tadi.
 */
function TeamCarousel({ team }: { team: TeamMember[] }) {
  const track = useRef<HTMLUListElement>(null);
  const frame = useRef(0);
  const [active, setActive] = useState(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = track.current;
      if (!el) return;
      const cards = Array.from(el.children) as HTMLElement[];
      const start = el.scrollLeft + (cards[0]?.offsetLeft ?? 0);
      let nearest = 0;
      cards.forEach((card, index) => {
        if (Math.abs(card.offsetLeft - start) < Math.abs(cards[nearest].offsetLeft - start)) nearest = index;
      });
      setActive(nearest);
    });
  };

  const goTo = (index: number) => {
    const el = track.current;
    const cards = el ? (Array.from(el.children) as HTMLElement[]) : [];
    if (!el || !cards[index]) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: cards[index].offsetLeft - cards[0].offsetLeft, behavior: smooth ? "smooth" : "auto" });
  };

  return (
    <>
      <ul ref={track} className={`ab-team-grid${team.length === 1 ? " is-single" : ""}`} onScroll={onScroll} aria-label="Jamoa a‘zolari">
        {team.map((member) => <TeamCard key={member.id} member={member} />)}
      </ul>
      {team.length > 1 && (
        <div className="ab-team-dots" role="group" aria-label="Jamoa a‘zolari bo‘yicha o‘tish">
          {team.map((member, index) => (
            <button key={member.id} type="button" aria-label={`${index + 1}-a‘zo: ${member.name}`} aria-current={index === active} onClick={() => goTo(index)} />
          ))}
        </div>
      )}
    </>
  );
}

/** «Jamoa» ichki sahifasi: hozirgi jamoa kartalari va avval loyihada bo'lganlar. */
function TeamPage({ team, alumni, onBack }: { team: TeamMember[]; alumni: TeamMember[]; onBack: () => void }) {
  useInnerHeader({ title: "Jamoa", onBack }, 1);
  return (
    <div className="ab ab-team-page">
      {team.length > 0 && (
        <section className="ab-team" aria-label="Jamoa a‘zolari">
          <TeamCarousel team={team} />
        </section>
      )}
      {alumni.length > 0 && (
        <section className="ab-team ab-alumni" aria-labelledby="ab-alumni-title">
          <h3 id="ab-alumni-title">Avval loyihada bo‘lganlar</h3>
          <ul className="ab-alumni-list">{alumni.map((member) => <AlumniCard key={member.id} member={member} />)}</ul>
        </section>
      )}
    </div>
  );
}

/** Haftalik muhokama chiptasi: sana qirqimi, kitob raqami, ikki vaqt mintaqasi va qolgan vaqt (daqiqa aniqligida). */
function SessionTicket({ journey, now, onOpenTalks }: { journey: Journey; now: number; onOpenTalks: () => void }) {
  const { live, next } = journey;
  const at = live !== null ? next.at - 7 * 86_400_000 : next.at;
  const day = new Date(at + 5 * 3_600_000);
  const localLine = localTimeLine(at);
  const action = live !== null ? "Suhbatga qo‘shilish" : "Suhbatlar bo‘limi";

  return (
    <section className={`ab-ticket${live !== null ? " is-live" : ""}`} aria-labelledby="ab-ticket-title">
      <div className="ab-ticket-stub">
        <span>{uzDays[day.getUTCDay()]}</span>
        <strong>{day.getUTCDate()}</strong>
        <span>{uzMonths[day.getUTCMonth()]}</span>
      </div>
      <div className="ab-ticket-body">
        <h3 id="ab-ticket-title">{live ?? next.n}-kitob muhokamasi</h3>
        <p>{SESSION.uzTime} Toshkent · {SESSION.korTime} Seul</p>
        {localLine && <p>{localLine}</p>}
        {live !== null ? (
          <p className="ab-ticket-left is-live"><i aria-hidden="true" /> Hozir efirda</p>
        ) : (
          <p className="ab-ticket-left" role="timer">{formatCountdown(next.at - now)} qoldi</p>
        )}
      </div>
      <button type="button" className="ab-ticket-go" onClick={onOpenTalks} aria-label={action} title={action}>
        <ArrowRight size={18} aria-hidden="true" />
      </button>
    </section>
  );
}

/** Telefonda tizim ulashish oynasi, u yo'q brauzerda — matn va havola nusxalanadi. */
async function shareAbout(completed: number, elapsed: string) {
  const text = `Bir Ilm — har shanba bitta kitob.\n${elapsed}dan beri ${completed} ta kitobni birga o‘qidik. Siz ham qo‘shiling!`;
  const url = `${siteOrigin()}${ABOUT_PATH}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: "Bir Ilm", text, url });
      return;
    }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    toast.success("Nusxalandi — xohlagan joyingizga yuboring.");
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) toast.error("Ulashib bo‘lmadi.");
  }
}

type AboutProps = {
  onBack: () => void;
  onOpenTalks: () => void;
  /** Sozlamalar (faqat admin): matn va video, jamoa, o'tgan kitoblar. */
  settingsOpen: boolean;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
};

/** «Biz haqimizda»: tanishtiruv videosi, raqamlar, haftalik muhokama, yillar bo'yicha yo'l va jamoa. */
export default function About({ onBack, onOpenTalks, settingsOpen, onOpenSettings, onCloseSettings }: AboutProps) {
  const { journey, about, loading, now } = useJourney();
  const isAdmin = useViewer()?.role === "admin";
  const [view, setView] = useState<"page" | "shelf" | "team">("page");
  const openView = (next: "shelf" | "team") => { setView(next); window.scrollTo({ top: 0 }); };
  // Yashirin a'zolar bu yerda hech kimga (adminga ham) ko'rinmaydi; ular faqat sozlamalarda boshqariladi.
  const { value: everyone } = useTeam();
  const team = useMemo(() => everyone.filter((member) => !member.former), [everyone]);
  const alumni = useMemo(() => everyone.filter((member) => member.former), [everyone]);
  const { completed, elapsed } = journey;
  const paragraphs = about.intro.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const donationAvailable = useDonationAvailable();
  const [donateOpen, setDonateOpen] = useState(false);

  useInnerHeader({ title: "Biz haqimizda", onBack, action: isAdmin ? { label: "Tahrirlash", onClick: onOpenSettings } : null, onShare: () => void shareAbout(completed, formatSpan(elapsed)) });

  if (settingsOpen && isAdmin) return <AboutSettings onClose={onCloseSettings} />;
  if (view === "shelf") return <JourneyShelfPage onBack={() => setView("page")} />;
  if (view === "team") return <TeamPage team={team} alumni={alumni} onBack={() => setView("page")} />;
  return (
    <div className="ab">
      <section className="ab-hero">
        <div className="ab-hero-copy">
          <h2>
            Har shanba — bitta kitob.
            <em>{formatSpan(elapsed)}dan beri.</em>
          </h2>
          {paragraphs.map((text, index) => (
            <p key={index}>{text}</p>
          ))}
        </div>
        <IntroVideo
          key={about.videoUrl}
          url={about.videoUrl}
          loading={loading}
          caption={{ title: "Har shanba — bitta kitob.", sub: `${completed} kitob · ${formatSpan(elapsed)}dan beri` }}
        />
      </section>

      <dl className="ab-stats">
        <div>
          <dt>kitob</dt>
          <dd><CountUp value={completed} /></dd>
        </div>
        <div>
          <dt>birga</dt>
          <dd>
            {elapsed.years > 0 && <>{elapsed.years}<span className="ab-unit">yil</span> </>}{elapsed.months}<span className="ab-unit">oy</span>
          </dd>
        </div>
        <div>
          <dt>yiliga</dt>
          <dd>{journey.perYear}</dd>
        </div>
      </dl>

      <SessionTicket journey={journey} now={now} onOpenTalks={onOpenTalks} />

      <section className="ab-journey" aria-labelledby="ab-journey-title">
        <div className="ab-journey-head">
          <h3 id="ab-journey-title">Bir Ilm yo‘li</h3>
          <span>jami kitoblar</span>
        </div>
        <Growth journey={journey} />
        <button type="button" className="ab-row" onClick={() => openView("shelf")}>
          Har bir haftani ko‘rish <ChevronRight size={18} aria-hidden="true" />
        </button>
      </section>

      {everyone.length > 0 && (
        <button type="button" className="ab-team-row" onClick={() => openView("team")}>
          <span className="ab-faces" aria-hidden="true">
            {(team.length ? team : alumni).slice(0, 4).map((member) => (
              <span key={member.id} className="ab-face"><MemberFace member={member} alt="" /></span>
            ))}
          </span>
          <span className="ab-team-row-label">Jamoa</span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      )}

      {donationAvailable && (
        <section className="ab-donate" aria-labelledby="ab-donate-title">
          <h3 id="ab-donate-title">Loyihani qo‘llab-quvvatlang</h3>
          <p>O‘zbekistondan ham, Koreyadan ham.</p>
          <button type="button" className="ab-donate-btn" onClick={() => setDonateOpen(true)}><HeartHandshake size={18} aria-hidden="true" /> Qo‘llab-quvvatlash</button>
        </section>
      )}
      <DonationDialog open={donateOpen} onOpenChange={setDonateOpen} />

      <footer className="ab-foot">
        <span>© Bir Ilm</span>
        <SocialLinks variant="footer" />
      </footer>
    </div>
  );
}
