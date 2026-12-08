"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { BookOpen } from "lucide-react";
import { COMMUNITY_LIMITS } from "@/shared/contract/community";
import { BookThumb } from "./book-thumb";

/** Kitob tanlash ro'yxatidagi bitta kitob (katalogdan, javon va haftaning kitobi belgisi bilan). */
export type BookOption = {
  id: string;
  title: string;
  author: string;
  coverUrl: string | null;
  color: string;
  /** Foydalanuvchi javonida saqlangan. */
  onShelf: boolean;
  /** Shu haftada muhokama qilinadigan kitob. */
  week: boolean;
};

const MAX_SHOWN = 8;

/** Bo'sh maydonda: haftaning kitobi va javondagilar; yozilganda — butun katalogdan mos kelganlari. */
function suggest(books: BookOption[], query: string) {
  const typed = query.trim().toLocaleLowerCase();
  // Tanlangan kitob nomi to'liq turgan bo'lsa, yana javonni ko'rsatamiz (boshqasini tanlash oson bo'lsin).
  const text = books.some((book) => book.title.toLocaleLowerCase() === typed) ? "" : typed;
  const rank = (book: BookOption) => (book.week ? 0 : book.onShelf ? 1 : 2);
  const pool = text
    ? books.filter((book) => `${book.title} ${book.author}`.toLocaleLowerCase().includes(text))
    : books.filter((book) => book.week || book.onShelf);
  return [...pool].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_SHOWN);
}

/**
 * «Qaysi kitob haqida?» maydoni: yozish mumkin, yoki ochiladigan ro'yxatdan javondagi kitob tanlanadi.
 * WAI-ARIA combobox (list autocomplete): ↑/↓ — tanlash, Enter — belgilash, Esc — yopish.
 */
export function BookPicker({ value, onChange, books }: { value: string; onChange: (value: string) => void; books: BookOption[] }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const options = useMemo(() => suggest(books, value), [books, value]);
  const expanded = open && options.length > 0;
  const optionId = (index: number) => `${listId}-o${index}`;

  const pick = (book: BookOption) => {
    onChange(book.title.slice(0, COMMUNITY_LIMITS.book));
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setOpen(true);
      setActive((index) => (index + step + options.length) % options.length);
    } else if (event.key === "Enter" && expanded && active >= 0) {
      event.preventDefault();
      pick(options[active]);
    } else if (event.key === "Escape" && expanded) {
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <div className="book-picker">
      <label className="composer-book">
        <BookOpen size={16} aria-hidden="true" />
        <input
          role="combobox"
          aria-label="Kitob nomi (ixtiyoriy)"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          placeholder="Qaysi kitob? Javondan tanlang"
          maxLength={COMMUNITY_LIMITS.book}
          value={value}
          onFocus={() => setOpen(true)}
          onBlur={() => { setOpen(false); setActive(-1); }}
          onChange={(event) => { onChange(event.target.value); setOpen(true); setActive(-1); }}
          onKeyDown={onKeyDown}
        />
      </label>
      <ul id={listId} role="listbox" aria-label="Javondagi kitoblar" className="book-picker-list" hidden={!expanded}>
        {expanded && options.map((book, index) => (
          <li
            key={book.id}
            id={optionId(index)}
            role="option"
            aria-selected={index === active}
            className={book.title === value.trim() ? "is-current" : undefined}
            // Bosilganda maydon fokusni yo'qotmasin (aks holda ro'yxat tanlovdan oldin yopiladi).
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => pick(book)}
          >
            <BookThumb title={book.title} coverUrl={book.coverUrl} color={book.color} />
            <span className="book-picker-text">
              <strong>{book.title}</strong>
              <small>{book.author}</small>
            </span>
            {book.week ? <em className="is-week">Bu hafta</em> : book.onShelf ? <em>Javonda</em> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
