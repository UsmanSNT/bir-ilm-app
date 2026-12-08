"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import { ListPlus, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { importJourneyTitles, notifySiteChanged, removeJourneyTitle, saveJourneyTitle, useAbout, useJourneyBooks } from "@/lib/api/site-client";
import type { JourneyBook } from "@/shared/contract";
import { JOURNEY_LIMITS, computeJourney, type Anchor } from "@/shared/journey";
import { parseJourneyList } from "@/shared/journey-import";
import { useInnerHeader } from "./inner-header";
import { useNow } from "./talk-format";
import { uzDateTashkent } from "./uz-date";

const WEEK = 7 * 86_400_000;

// Namuna ro'yxat maydonining o'zida (placeholder) ko'rinadi — alohida izoh kerak emas.
const EXAMPLE = `247. Kichik shahzoda — Sent-Ekzyuperi
2026-10-10 | Alkimyogar | Paulo Koelo
03.10.2026  «Atom odatlar»
244-kitob: Barkamol farzand`;

type View = { kind: "title"; n: number } | { kind: "import" } | null;

/** Admin: muhokama qilingan kitoblar (yangisi tepada), qidiruv, bitta haftaning nomi va ro'yxatni bir yo'la joylash. */
export function AdminJourney() {
  const { value: about } = useAbout();
  const { value: books } = useJourneyBooks();
  const minute = Math.floor(useNow(60_000) / 60_000) * 60_000;
  const journey = useMemo(() => computeJourney(about.anchor, minute), [about.anchor, minute]);
  const titles = useMemo(() => new Map(books.map((entry) => [entry.number, entry])), [books]);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>(null);

  const top = Math.max(journey.completed, journey.live ?? 0);
  const sessionAt = (n: number) => journey.start + (n - 1) * WEEK;
  const rows = useMemo(() => {
    const all = Array.from({ length: top }, (_, index) => top - index);
    const q = query.trim().toLocaleLowerCase("uz");
    if (!q) return all;
    return all.filter((n) => {
      const entry = titles.get(n);
      return String(n).startsWith(q) || Boolean(entry && `${entry.title} ${entry.author}`.toLocaleLowerCase("uz").includes(q));
    });
  }, [top, query, titles]);

  if (view?.kind === "title") {
    return <JourneyTitleForm key={view.n} number={view.n} at={sessionAt(view.n)} entry={titles.get(view.n) ?? null} onClose={() => setView(null)} />;
  }
  if (view?.kind === "import") return <JourneyImportForm anchor={about.anchor} entries={books} onClose={() => setView(null)} />;

  return (
    <div className="abs-books">
      <div className="abs-search">
        <label className="abs-search-field">
          <Search size={18} aria-hidden="true" />
          <input type="search" inputMode="search" placeholder="Raqam yoki nom" aria-label="Qidirish: kitob raqami yoki nomi" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="button" className="abs-dark" onClick={() => setView({ kind: "import" })}><ListPlus size={16} aria-hidden="true" /> Ro‘yxat joylash</button>
      </div>
      <section className="abs-card abs-weeks" aria-labelledby="abs-weeks-title">
        <div className="abs-weeks-head">
          <h3 id="abs-weeks-title">{journey.completed} ta muhokama</h3>
          <span>yangisi tepada</span>
        </div>
        {rows.length === 0 ? (
          <p className="abs-empty">Topilmadi</p>
        ) : (
          <ul>
            {rows.map((n) => {
              const entry = titles.get(n);
              return (
                <li key={n}>
                  <button type="button" className="abs-week" onClick={() => setView({ kind: "title", n })} aria-label={`${n}-kitob: ${entry ? entry.title : "nomi yozilmagan"}`}>
                    <span className={`abs-week-n${n % 50 === 0 ? " is-milestone" : ""}`}>{n}</span>
                    <span className="abs-week-t">
                      {entry ? <><strong>{entry.title}</strong>{entry.author && <small>{entry.author}</small>}</> : <strong className="is-empty">Nomi yozilmagan</strong>}
                    </span>
                    {entry ? <span className="abs-week-d">{uzDateTashkent(sessionAt(n), false)}</span> : <span className="abs-week-add"><Plus size={14} aria-hidden="true" /> Nom</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Admin: bitta haftaning kitob nomi (o'tgan yoki rejadagi). «Saqlash» — navbarda. */
export function JourneyTitleForm({ number, at, entry, onClose }: { number: number; at: number; entry: JourneyBook | null; onClose: () => void }) {
  const [title, setTitle] = useState(entry?.title ?? "");
  const [author, setAuthor] = useState(entry?.author ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const linked = Boolean(entry?.bookId);
  useInnerHeader({
    title: `${number}-kitob`,
    onBack: () => { if (!busy) onClose(); },
    action: linked ? null : { label: busy ? "Saqlanmoqda…" : "Saqlash", tone: "primary", disabled: busy || !title.trim(), onClick: () => formRef.current?.requestSubmit() },
  }, 2);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      notifySiteChanged();
      toast.success(success);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) void run(() => saveJourneyTitle(number, { title, author }), "Kitob nomi saqlandi");
  };

  return (
    <form ref={formRef} className="abs-form abs-sub" onSubmit={submit}>
      <p className="abs-note">{uzDateTashkent(at)}, shanba</p>
      {linked ? (
        <p className="abs-note">«{entry?.title}» kutubxonadagi kitobga bog‘langan: nomi kitob oynasidan o‘zgaradi.</p>
      ) : (
        <>
          <section className="abs-card abs-fields">
            <div>
              <label className="abs-label" htmlFor="abs-week-title">Kitob nomi</label>
              <input id="abs-week-title" className="abs-input" required autoFocus maxLength={JOURNEY_LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label className="abs-label" htmlFor="abs-week-author">Muallif</label>
              <input id="abs-week-author" className="abs-input" maxLength={JOURNEY_LIMITS.author} value={author} onChange={(e) => setAuthor(e.target.value)} />
            </div>
          </section>
          {error && <p className="admin-error" role="alert">{error}</p>}
          {entry && (
            <button type="button" className="abs-delete" disabled={busy} onClick={() => void run(() => removeJourneyTitle(number), "Kitob nomi olib tashlandi")}>
              <Trash2 size={16} aria-hidden="true" /> Nomini olib tashlash
            </button>
          )}
        </>
      )}
    </form>
  );
}

/** Admin: o'tgan kitoblar ro'yxatini matndan bir yo'la joylash. Joylashdan oldin nimalar tanilgani ko'rsatiladi. */
export function JourneyImportForm({ anchor, entries, onClose }: { anchor: Anchor; entries: JourneyBook[]; onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const parsed = useMemo(() => parseJourneyList(text, anchor), [text, anchor]);
  const existing = useMemo(() => new Map(entries.map((entry) => [entry.number, entry])), [entries]);

  const linked = parsed.rows.filter((row) => existing.get(row.number)?.bookId).length;
  const replacing = parsed.rows.filter((row) => existing.has(row.number) && !existing.get(row.number)?.bookId).length;
  const tooMany = parsed.rows.length > JOURNEY_LIMITS.importRows;
  const blocked = parsed.rows.length === 0 || parsed.issues.length > 0 || tooMany;
  const formRef = useRef<HTMLFormElement>(null);
  useInnerHeader({
    title: "Ro‘yxat joylash",
    onBack: () => { if (!busy) onClose(); },
    action: { label: busy ? "Joylanmoqda…" : "Joylash", tone: "primary", disabled: busy || blocked, onClick: () => formRef.current?.requestSubmit() },
  }, 2);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || blocked) return;
    setBusy(true);
    setError("");
    try {
      const result = await importJourneyTitles(parsed.rows);
      notifySiteChanged();
      toast.success(`${result.saved} ta kitob nomi saqlandi${result.skipped.length ? `, ${result.skipped.length} tasi o‘tkazib yuborildi` : ""}`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} className="abs-form abs-sub" onSubmit={(e) => void submit(e)}>
      <section className="abs-card">
        <div className="abs-label-row">
          <label className="abs-label" htmlFor="abs-import">Har qatorda: raqam yoki sana, nom, muallif</label>
          <span aria-live="polite">{parsed.rows.length} ta</span>
        </div>
        <textarea id="abs-import" className="abs-input abs-mono" rows={10} spellCheck={false} placeholder={EXAMPLE} value={text} onChange={(e) => setText(e.target.value)} />
      </section>

      {parsed.issues.length > 0 && (
        <div className="ab-journey-issues" role="alert">
          <strong>{parsed.issues.length} ta qator tushunilmadi — to‘g‘rilang:</strong>
          <ul>
            {parsed.issues.slice(0, 6).map((issue) => (
              <li key={issue.line}><b>{issue.line}-qator:</b> {issue.reason} <em>«{issue.text}»</em></li>
            ))}
          </ul>
          {parsed.issues.length > 6 && <small>…va yana {parsed.issues.length - 6} ta.</small>}
        </div>
      )}
      {tooMany && <p className="admin-error" role="alert">Bir yo‘la {JOURNEY_LIMITS.importRows} tadan ko‘p kitob joylab bo‘lmaydi.</p>}

      {parsed.rows.length > 0 && parsed.issues.length === 0 && (
        <div className="ab-journey-preview">
          <ol>
            {parsed.rows.slice(0, 5).map((row) => (
              <li key={row.number}><b>{row.number}</b> {row.title}{row.author ? <small> — {row.author}</small> : null}</li>
            ))}
          </ol>
          {parsed.rows.length > 5 && <small>…va yana {parsed.rows.length - 5} ta.</small>}
          {(replacing > 0 || linked > 0 || parsed.duplicates > 0) && (
            <p className="ab-journey-note">
              {replacing > 0 && <>Yozilgan {replacing} ta nom almashtiriladi. </>}
              {linked > 0 && <>{linked} ta hafta suhbatga bog‘langan — o‘tkazib yuboriladi. </>}
              {parsed.duplicates > 0 && <>{parsed.duplicates} ta raqam takrorlangan — oxirgisi olinadi.</>}
            </p>
          )}
        </div>
      )}

      {error && <p className="admin-error" role="alert">{error}</p>}
    </form>
  );
}
