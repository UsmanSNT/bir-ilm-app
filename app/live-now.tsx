"use client";

import { ChevronRight } from "lucide-react";
import { useTalks } from "./use-talks";

/** Bosh sahifada: hozir ketayotgan suhbat(lar). Bosilsa — shu suhbatga kiriladi (mehmon avval hisobiga kiradi). */
export default function LiveNow({ onOpen }: { onOpen: (id: string) => void }) {
  const live = useTalks().sessions.filter((s) => s.status === "live");
  if (!live.length) return null;
  return (
    <div className="live-now" role="region" aria-label="Hozir jonli efirda">
      {live.map((talk) => (
        <button key={talk.id} type="button" onClick={() => onOpen(talk.id)}>
          <span className="tb-badge live"><i /> JONLI</span>
          <span className="live-now-text">
            <strong>{talk.bookTitle}</strong>
            <small>{talk.participantCount > 0 ? `${talk.participantCount} kishi qatnashmoqda` : "Suhbat boshlandi"}</small>
          </span>
          <span className="live-now-go">Qo‘shilish <ChevronRight size={16} aria-hidden="true" /></span>
        </button>
      ))}
    </div>
  );
}
