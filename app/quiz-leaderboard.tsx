"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Trophy } from "lucide-react";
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

function Podium({ rows, meId }: { rows: QuizLeaderboardRow[]; meId: string | null }) {
  // 2-o'rin, 1-o'rin, 3-o'rin: o'rtadagi eng baland.
  const order = [rows[1], rows[0], rows[2]].filter((row): row is QuizLeaderboardRow => Boolean(row));
  return (
    <ol className="qb-podium" aria-label="Eng yaxshi uchtalik">
      {order.map((row) => (
        <li key={row.userId} className={`qb-place is-${Math.min(row.rank, 3)}${row.userId === meId ? " is-me" : ""}`}>
          <Avatar row={row} size="lg" />
          <span className="qb-place-name">{row.name}{row.userId === meId ? " (siz)" : ""}</span>
          <span className="qb-place-score">{points.format(row.score)} <small>ball</small></span>
          <span className="qb-place-block"><b>{row.rank}</b></span>
        </li>
      ))}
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
        <small>{row.quizzes} viktorina · {row.correct} to‘g‘ri javob</small>
      </span>
      <span className="qb-score">{points.format(row.score)}</span>
    </li>
  );
}

/** Bo'sh reytingda sabab: jamoaviy o'yin bo'lmagan yoki hech kim yechmagan. */
function emptyText(mode: QuizResultMode, period: QuizLeaderboardPeriod): string {
  if (mode === "team") {
    return period === "week"
      ? "Bu hafta jamoaviy viktorina bo‘lmagan. «Umumiy»ni tanlang yoki jonli viktorina tugagach natijalar shu yerda chiqadi."
      : "Hali jamoaviy viktorina natijasi yo‘q.";
  }
  return period === "week"
    ? "Bu hafta hali yakka natija yo‘q. Viktorinani yeching — ball shu yerda chiqadi."
    : "Hali yakka natija yo‘q.";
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
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(() => {
    fetchQuizLeaderboard(period, mode)
      .then((next) => { setData(next); setError(false); })
      .catch(() => setError(true));
  }, [period, mode]);

  useEffect(() => {
    load();
    window.addEventListener(QUIZ_RESULT_SAVED, load);
    window.addEventListener(QUIZZES_CHANGED, load);
    return () => {
      window.removeEventListener(QUIZ_RESULT_SAVED, load);
      window.removeEventListener(QUIZZES_CHANGED, load);
    };
  }, [load]);

  const current = data?.period === period && data.mode === mode;
  const rows = current ? data.rows : [];
  const me = current ? data.me : null;
  const rest = rows.slice(3);
  const shown = expanded ? rest : rest.slice(0, COLLAPSED);
  const meVisible = Boolean(me && (me.rank <= 3 || shown.some((row) => row.userId === me.userId)));

  return (
    <section className="qb" aria-labelledby="qb-title">
      <div className="qb-head">
        <h2 id="qb-title"><Trophy size={20} aria-hidden="true" /> Bilimdonlar reytingi</h2>
      </div>
      <div className="qb-filters">
        <div className="qb-tabs" role="tablist" aria-label="Natija turi">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => { setMode(m.id); setExpanded(false); }}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="qb-tabs" role="tablist" aria-label="Davr">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={period === p.id} onClick={() => { setPeriod(p.id); setExpanded(false); }}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <p className="qb-note">
        Har bir viktorinadagi birinchi natijangiz hisoblanadi. Jamoaviy va yakka natijalar alohida.
        Jamoaviy o‘yinda 1–3-o‘rin egalariga qo‘shimcha ball beriladi. Barcha ballar faollar reytingiga qo‘shiladi.
      </p>

      {error && <p className="qb-empty" role="alert">Reytingni yuklab bo‘lmadi. Internetni tekshiring.</p>}
      {!error && !data && <p className="qb-empty" role="status">Yuklanmoqda…</p>}
      {!error && current && rows.length === 0 && (
        <p className="qb-empty">{emptyText(mode, period)}</p>
      )}

      {rows.length > 0 && <Podium rows={rows.slice(0, 3)} meId={me?.userId ?? null} />}
      {shown.length > 0 && (
        <ol className="qb-list" start={4}>
          {shown.map((row) => <Row key={row.userId} row={row} me={row.userId === me?.userId} />)}
        </ol>
      )}
      {rest.length > COLLAPSED && (
        <button type="button" className="qb-more" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Yig‘ish" : `Barchasi (${rows.length})`} <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
      {me && !meVisible && (
        <ol className="qb-list is-me-pin" aria-label="Sizning o‘rningiz">
          <Row row={me} me />
        </ol>
      )}
      {current && rows.length > 0 && !me && (
        <p className="qb-hint">Viktorina yeching — natijangiz reytingda ko‘rinadi. Saqlanishi uchun hisobingizga kiring.</p>
      )}
    </section>
  );
}
