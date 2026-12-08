"use client";

import { useId } from "react";
import { Palette, PenLine } from "lucide-react";
import { BookThumb } from "./book-thumb";

/**
 * Lenta tepasidagi «Haftaning kitobi» kartasi: shu hafta o'qilayotgan kitob haqida yozishga undaydi.
 * Tugmalar muharrirni kitob nomi qo'yilgan holda ochadi.
 */
export function WeekPrompt({ book, pages, total, disabled = false, onQuote, onWrite }: {
  book: { title: string; author: string; coverUrl: string | null; color: string };
  pages: number;
  total: number;
  disabled?: boolean;
  onQuote: () => void;
  onWrite: () => void;
}) {
  const titleId = useId();
  const read = Math.max(0, Math.min(pages, total));
  return (
    <section className="week-prompt" aria-labelledby={titleId}>
      <div className="week-prompt-book">
        <BookThumb title={book.title} coverUrl={book.coverUrl} color={book.color} className="week-prompt-cover" />
        <div className="week-prompt-info">
          <span className="week-prompt-eyebrow">Haftaning kitobi</span>
          <h3 id={titleId}>{book.title}</h3>
          <small>{total > 0 ? `Siz: ${read} / ${total} bet` : book.author}</small>
        </div>
      </div>
      <p>Bugungi o‘qiganingizdan bir jumla yoki fikr ulashing — kitob nomi o‘zi qo‘shiladi.</p>
      <div className="week-prompt-actions">
        <button type="button" className="is-primary" disabled={disabled} onClick={onQuote}><Palette size={17} aria-hidden="true" />Iqtibos kartasi</button>
        <button type="button" disabled={disabled} onClick={onWrite}><PenLine size={17} aria-hidden="true" />Fikr yozish</button>
      </div>
    </section>
  );
}
