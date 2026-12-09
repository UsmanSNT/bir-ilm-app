"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, CircleHelp, Crown, RotateCw, Trophy } from "lucide-react";
import { absoluteUrl } from "@/lib/api/config";
import { QUIZZES_CHANGED, fetchQuizLeaderboard } from "@/lib/api/quiz-client";
import type { QuizLeaderboard, QuizLeaderboardPeriod, QuizLeaderboardRow, QuizResultMode } from "@/shared/contract";

/** Natija saqlanganda (mustaqil yoki jonli) reyting o'zi yangilanadi. */
export const QUIZ_RESULT_SAVED = "bir-quiz-result-saved";
export const notifyQuizResultSaved = () => window.dispatchEvent(new Event(QUIZ_RESULT_SAVED));

const PERIODS: { id: QuizLeaderboardPeriod; label: string }[] = [
  { id: "week", label: "7 kun" },
  { id: "all", label: "Umumiy" },
];
const MODES: { id: QuizResultMode; label: string }[] = [
  { id: "team", label: "Jamoaviy" },
  { id: "solo", label: "Yakka" },
];
const RULES = [
  "Har bir viktorinada birinchi natijangiz hisoblanadi.",
  "Jamoaviy va yakka natijalar alohida yuritiladi.",
  "Jamoaviy o‘yinda 1–3-o‘rin qo‘shimcha ball oladi.",
  "Barcha ballar faollar reytingiga ham qo‘shiladi.",
];
const COLLAPSED = 10;
const points = new Intl.NumberFormat("ru-RU");

function Avatar({ row, size }: { row: QuizLeaderboardRow; size: "lg" | "sm" }) {
  return (
    <span className={`qb-avatar is-${size}`} aria-hidden="true">
      {row.avatarUrl
        // eslint-disable-next-line @next/next/no-img-element -- foydalanuvchi avatari, tashqi manzil bo'lishi mumkin
        ? <img src={absoluteUrl(row.avatarUrl)} alt="" referrerPolicy="no-referrer" loading="lazy" />
        : row.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** `seg` — asosiy tanlov (to'liq kenglik), `chips` — ikkinchi darajali (davr). */
function Segmented<T extends string>({ label, options, value, onChange, variant }: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  variant: "seg" | "chips";
}) {
  return (
    <div className={`qb-${variant}`} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Podium({ rows, meId }: { rows: QuizLeaderboardRow[]; meId: string | null }) {
  // 2-o'rin, 1-o'rin, 3-o'rin: o'rtadagi eng baland.
  const order = [rows[1], rows[0], rows[2]].filter((row): row is QuizLeaderboardRow => Boolean(row));
  return (
    <ol className="qb-podium" aria-label="Eng yaxshi uchtalik">
      {order.map((row) => {
        const place = Math.min(row.rank, 3);
        const me = row.userId === meId;
        return (
          <li key={row.userId} className={`qb-place is-${place}${me ? " is-me" : ""}`}>
            <span className="qb-place-face">
              {place === 1 && <Crown className="qb-crown" size={20} aria-hidden="true" />}
              <Avatar row={row} size="lg" />
            </span>
            <span className="qb-place-name">{row.name}{me ? " (siz)" : ""}</span>
            <span className="qb-place-score">{points.format(row.score)}</span>
            <span className="qb-place-step" aria-label={`${row.rank}-o‘rin`}>{row.rank}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Row({ row, me }: { row: QuizLeaderboardRow; me: boolean }) {
  return (
    <li className={`qb-row${me ? " is-me" : ""}`}>
      <span className="qb-rank">{row.rank}</span>
      <Avatar row={row} size="sm" />
      <span className="qb-who">
        <strong>{row.name}{me ? " (siz)" : ""}</strong>
        <small>{row.quizzes} viktorina · {row.correct} to‘g‘ri</small>
      </span>
      <span className="qb-score">{points.format(row.score)}</span>
    </li>
  );
}

function State({ title, text, action, alert = false }: { title: string; text: string; action?: ReactNode; alert?: boolean }) {
  return (
    <div className="qb-state" role={alert ? "alert" : undefined}>
      <span className="qb-state-icon" aria-hidden="true"><Trophy size={24} /></span>
      <strong>{title}</strong>
      <p>{text}</p>
      {action}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="qb-skeleton" role="status">
      <span className="sr-only">Yuklanmoqda…</span>
      <span /><span /><span />
    </div>
  );
}

/** Bo'sh reytingda sabab: jamoaviy o'yin bo'lmagan yoki hech kim yechmagan. */
function emptyState(mode: QuizResultMode, period: QuizLeaderboardPeriod): { title: string; text: string } {
  if (mode === "team") {
    return period === "week"
      ? { title: "Bu hafta jamoaviy o‘yin bo‘lmadi", text: "Jonli viktorina tugagach natijalar shu yerda chiqadi." }
      : { title: "Hali jamoaviy natija yo‘q", text: "Birinchi jonli viktorinadan keyin reyting shu yerda paydo bo‘ladi." };
  }
  return period === "week"
    ? { title: "Bu hafta yakka natija yo‘q", text: "Viktorinani yeching — ball shu yerda chiqadi." }
    : { title: "Hali yakka natija yo‘q", text: "Viktorinani yeching va reytingni birinchi bo‘lib boshlang." };
}

/**
 * Bilimdonlar reytingi (serverdan): har bir viktorinadagi eng yaxshi ballar yig'indisi.
 * «7 kun» — so'nggi hafta natijalari; «Umumiy» — barcha vaqt.
 */
export function QuizLeaderboardPanel() {
  const [period, setPeriod] = useState<QuizLeaderboardPeriod>("week");
  const [mode, setMode] = useState<QuizResultMode>("team");
  const [data, setData] = useState<QuizLeaderboard | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    // Filtr almashganda kechikkan eski javob yangisini ustidan yozmasin.
    let alive = true;
    const load = () => {
      fetchQuizLeaderboard(period, mode)
        .then((next) => { if (alive) { setData(next); setError(false); } })
        .catch(() => { if (alive) setError(true); });
    };
    load();
    window.addEventListener(QUIZ_RESULT_SAVED, load);
    window.addEventListener(QUIZZES_CHANGED, load);
    return () => {
      alive = false;
      window.removeEventListener(QUIZ_RESULT_SAVED, load);
      window.removeEventListener(QUIZZES_CHANGED, load);
    };
  }, [period, mode, attempt]);

  const choose = (next: { period?: QuizLeaderboardPeriod; mode?: QuizResultMode }) => {
    if (next.period) setPeriod(next.period);
    if (next.mode) setMode(next.mode);
    setExpanded(false);
    setError(false);
  };

  const current = data?.period === period && data.mode === mode;
  const rows = current ? data.rows : [];
  const me = current ? data.me : null;
  const rest = rows.slice(3);
  const shown = expanded ? rest : rest.slice(0, COLLAPSED);
  const meVisible = Boolean(me && (me.rank <= 3 || shown.some((row) => row.userId === me.userId)));
  const empty = emptyState(mode, period);

  return (
    <section className="qb" aria-labelledby="qb-title">
      <div className="qb-head">
        <span className="qb-head-icon" aria-hidden="true"><Trophy size={18} /></span>
        <h2 id="qb-title">Bilimdonlar reytingi</h2>
        <button
          type="button"
          className="qb-help"
          aria-expanded={rulesOpen}
          aria-controls="qb-rules"
          aria-label="Ball qanday hisoblanadi"
          title="Ball qanday hisoblanadi"
          onClick={() => setRulesOpen((open) => !open)}
        >
          <CircleHelp size={20} aria-hidden="true" />
        </button>
      </div>
      <ul id="qb-rules" className="qb-rules" hidden={!rulesOpen}>
        {RULES.map((rule) => <li key={rule}>{rule}</li>)}
      </ul>

      <div className="qb-filters">
        <Segmented variant="seg" label="Natija turi" options={MODES} value={mode} onChange={(next) => choose({ mode: next })} />
        <Segmented variant="chips" label="Davr" options={PERIODS} value={period} onChange={(next) => choose({ period: next })} />
      </div>

      {error && (
        <State
          alert
          title="Reyting yuklanmadi"
          text="Internetni tekshirib, qayta urinib ko‘ring."
          action={(
            <button type="button" className="qb-state-action" onClick={() => { setError(false); setAttempt((n) => n + 1); }}>
              <RotateCw size={16} aria-hidden="true" /> Qayta urinish
            </button>
          )}
        />
      )}
      {!error && !current && <Skeleton />}
      {!error && current && rows.length === 0 && (
        <State
          title={empty.title}
          text={empty.text}
          action={period === "week" && (
            <button type="button" className="qb-state-action" onClick={() => choose({ period: "all" })}>Umumiy reytingni ko‘rish</button>
          )}
        />
      )}

      {!error && rows.length > 0 && <Podium rows={rows.slice(0, 3)} meId={me?.userId ?? null} />}
      {!error && shown.length > 0 && (
        <ol className="qb-list" start={4}>
          {shown.map((row) => <Row key={row.userId} row={row} me={row.userId === me?.userId} />)}
        </ol>
      )}
      {!error && rest.length > COLLAPSED && (
        <button type="button" className="qb-more" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Yig‘ish" : `Barchasi (${rows.length})`} <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
      {!error && me && !meVisible && (
        <div className="qb-mine">
          <span className="qb-mine-label">Sizning o‘rningiz</span>
          <ol className="qb-list" aria-label="Sizning o‘rningiz">
            <Row row={me} me />
          </ol>
        </div>
      )}
      {!error && current && rows.length > 0 && !me && (
        <p className="qb-hint">Viktorina yeching — natijangiz reytingda ko‘rinadi. Saqlanishi uchun hisobingizga kiring.</p>
      )}
    </section>
  );
}
