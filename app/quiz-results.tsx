"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fetchQuizResults } from "@/lib/api/quiz-client";
import { useViewer } from "@/lib/api/roles-client";
import { uzDateTimeTashkent } from "./uz-date";
import { QUIZ_WINDOW_RUN, type QuizRankRow, type QuizResultsHistory } from "@/shared/contract";
import "./quiz-results.css";


function Board({ rows, meId }: { rows: QuizRankRow[]; meId: string | null }) {
  return (
    <ol className="qr-board">
      {rows.map((row) => (
        <li key={row.userId} className={`${row.rank <= 3 ? `is-top is-${row.rank}` : ""}${row.userId === meId ? " is-me" : ""}`.trim() || undefined}>
          <span className="qr-rank">{row.rank}</span>
          <span className="qr-name">{row.name}{row.userId === meId ? " (siz)" : ""}</span>
          <span className="qr-score">
            {row.score + row.bonus} ball
            {row.bonus > 0 && <small className="qr-bonus"> (+{row.bonus} o‘rin)</small>}
          </span>
          <span className="qr-correct">{row.correct}/{row.total}</span>
        </li>
      ))}
    </ol>
  );
}

/** Oyna ichidagi qism: oyna yopilganda o'chiriladi, shuning uchun har ochilishda toza holatdan yuklanadi. */
function ResultsBody({ quizId }: { quizId: string }) {
  const [data, setData] = useState<QuizResultsHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const meId = useViewer()?.userId ?? null;

  useEffect(() => {
    let alive = true;
    fetchQuizResults(quizId)
      .then((result) => { if (alive) setData(result); })
      .catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : "Natijalarni yuklab bo‘lmadi."); });
    return () => { alive = false; };
  }, [quizId]);

  return (
    <>
      {error && <p role="alert" className="qr-empty">{error}</p>}
      {!data && !error && <p className="qr-empty">Yuklanmoqda…</p>}
      {data && data.sessions.length === 0 && data.solo.length === 0 && <p className="qr-empty">Hali natija yo‘q.</p>}
      {data?.sessions.map((session) => (
        <section key={`${session.sessionId}-${session.run}`} className="qr-section">
          <h3>
            {uzDateTimeTashkent(Date.parse(session.startsAt))} · {session.run === QUIZ_WINDOW_RUN ? "Vaqt oynasi" : `${session.run}-o‘tkazish`} · {session.participants} ishtirokchi
          </h3>
          <Board rows={session.rows} meId={meId} />
        </section>
      ))}
      {data && data.solo.length > 0 && (
        <section className="qr-section">
          <h3>Mustaqil (eng yaxshi natija)</h3>
          <Board rows={data.solo} meId={meId} />
        </section>
      )}
    </>
  );
}

/** Viktorina bo'yicha natijalar: har bir jonli sessiya (o'rinlar bilan) va mustaqil eng yaxshi natijalar. */
export function QuizResultsDialog({
  quizId,
  title,
  open,
  onOpenChange,
}: {
  quizId: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="qr-sheet">
        <DialogTitle>Natijalar</DialogTitle>
        <DialogDescription>{title}</DialogDescription>
        <ResultsBody quizId={quizId} />
      </DialogContent>
    </Dialog>
  );
}
