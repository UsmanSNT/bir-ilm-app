"use client";

import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { LIBRARY_LIMITS, type BookComment, type Viewer } from "@/shared/contract";
import { useBookComments } from "@/lib/api/books-client";
import { parseServerTime, relativeTimeUz } from "@/lib/format-time";
import { LoginDialog } from "./login-dialog";

/** Avatar fonlari: oq harf bilan har biri kamida 4.5:1 kontrastli. */
const AVATAR_TONES = ["#2c4398", "#0d7a79", "#8a6511", "#9c2f26"] as const;

function avatarTone(userId: string): string {
  let hash = 0;
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function isoOf(serverTime: string): string | undefined {
  const at = parseServerTime(serverTime);
  return Number.isNaN(at) ? undefined : new Date(at).toISOString();
}

/**
 * Kitob izohlari: ro'yxat, yozish formasi va kirmagan foydalanuvchi uchun kirish taklifi.
 * Parent `key={bookId}` bilan qayta yaratadi — matn va yuborish holati kitoblar o'rtasida o'tmaydi.
 */
export default function BookComments({ bookId, viewer }: { bookId: string; viewer: Viewer | null }) {
  const { items, loading, error, add } = useBookComments(bookId);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const headingId = useId();
  const fieldId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await add(body);
      setDraft("");
      toast.success("Izohingiz qo‘shildi");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Izoh saqlanmadi. Qayta urinib ko‘ring.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="lib-comments" aria-labelledby={headingId}>
      <header className="lib-comments-head">
        <h3 id={headingId}>Izohlar</h3>
        {!loading && !error && <span className="lib-count" aria-label={`${items.length} ta izoh`}>{items.length}</span>}
      </header>

      {viewer === null ? null : viewer.signedIn ? (
        <form className="lib-composer" onSubmit={submit}>
          <label className="lib-composer-label" htmlFor={fieldId}>Izohingiz</label>
          <textarea
            id={fieldId}
            rows={3}
            maxLength={LIBRARY_LIMITS.commentBody}
            value={draft}
            disabled={sending}
            placeholder="Kitob haqida fikringiz, taassurotingiz…"
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="lib-composer-foot">
            <span className="lib-composer-as">«{viewer.name}» nomidan</span>
            <span className="lib-counter">{draft.length}/{LIBRARY_LIMITS.commentBody}</span>
            <button type="submit" className="button lib-send" disabled={sending || !draft.trim()}>
              {sending ? "Yuborilmoqda…" : "Izoh qoldirish"}
            </button>
          </div>
        </form>
      ) : (
        <div className="lib-signin">
          <p>Izoh qoldirish uchun hisobingizga kiring.</p>
          <button type="button" className="button" onClick={() => setLoginOpen(true)}>Kirish</button>
        </div>
      )}

      {loading ? (
        <p className="lib-empty">Izohlar yuklanmoqda…</p>
      ) : error ? (
        <p className="lib-error" role="alert">Izohlarni yuklab bo‘lmadi: {error}</p>
      ) : items.length === 0 ? (
        <p className="lib-empty">Hali izoh yo‘q. Birinchi bo‘lib fikringizni yozing.</p>
      ) : (
        <ol className="lib-comment-list">
          {items.map((comment: BookComment) => (
            <li key={comment.id} className="lib-comment">
              <span className="lib-avatar" style={{ background: avatarTone(comment.userId) }} aria-hidden="true">
                {comment.name.trim().charAt(0).toUpperCase() || "K"}
              </span>
              <div className="lib-comment-body">
                <p className="lib-comment-meta">
                  <strong>{comment.name}</strong>
                  <time dateTime={isoOf(comment.createdAt)}>{relativeTimeUz(comment.createdAt)}</time>
                </p>
                <p className="lib-comment-text">{comment.body}</p>
              </div>
            </li>
          ))}
        </ol>
      )}

      {viewer && <LoginDialog viewer={viewer} open={loginOpen} onOpenChange={setLoginOpen} />}
    </section>
  );
}
