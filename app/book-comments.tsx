"use client";

import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { LIBRARY_LIMITS, type BookComment, type Viewer } from "@/shared/contract";
import { useBookComments } from "@/lib/api/books-client";
import { parseServerTime, relativeTimeUz } from "@/lib/format-time";
import { LoginDialog } from "./login-dialog";

/** Avatar fonlari: oq harf bilan har biri kamida 4.5:1 kontrastli. */
const AVATAR_TONES = ["#2c4398", "#0d7a79", "#8a6511", "#9c2f26"] as const;

/** Avatar rangi ism bo'yicha: bir xil ism — har doim bir xil rang (identifikator ochilmaydi). */
function avatarTone(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function isoOf(serverTime: string): string | undefined {
  const at = parseServerTime(serverTime);
  return Number.isNaN(at) ? undefined : new Date(at).toISOString();
}

/**
 * Kitob izohlari: ro'yxat, yozish, tahrirlash (muallif), o'chirish (muallif yoki moderator)
 * va eskiroq izohlarni yuklash. Parent `key={bookId}` bilan qayta yaratadi — matn va holatlar
 * kitoblar o'rtasida o'tmaydi.
 */
export default function BookComments({ bookId, viewer }: { bookId: string; viewer: Viewer | null }) {
  const comments = useBookComments(bookId);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const headingId = useId();
  const fieldId = useId();
  const editId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await comments.add(body);
      setDraft("");
      toast.success("Izohingiz qo‘shildi");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Izoh saqlanmadi. Qayta urinib ko‘ring.");
    } finally {
      setSending(false);
    }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const body = editing.text.trim();
    if (!body || savingEdit) return;
    setSavingEdit(true);
    try {
      await comments.edit(editing.id, body);
      setEditing(null);
      toast.success("Izoh tahrirlandi");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Izoh tahrirlanmadi.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function remove(commentId: number) {
    if (confirmId !== commentId) {
      setConfirmId(commentId);
      return;
    }
    setRemovingId(commentId);
    try {
      await comments.remove(commentId);
      setConfirmId(null);
      toast.success("Izoh o‘chirildi");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Izoh o‘chirilmadi.");
    } finally {
      setRemovingId(null);
    }
  }

  async function loadOlder() {
    setLoadingOlder(true);
    try {
      await comments.loadOlder();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Izohlar yuklanmadi.");
    } finally {
      setLoadingOlder(false);
    }
  }

  const listReady = !comments.loading && !comments.error;

  return (
    <section className="lib-comments" aria-labelledby={headingId}>
      <header className="lib-comments-head">
        <h3 id={headingId}>Izohlar</h3>
        {listReady && <span className="lib-count" aria-label={`${comments.total} ta izoh`}>{comments.total}</span>}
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

      {comments.loading ? (
        <p className="lib-empty">Izohlar yuklanmoqda…</p>
      ) : comments.error ? (
        <p className="lib-error" role="alert">Izohlarni yuklab bo‘lmadi: {comments.error}</p>
      ) : comments.items.length === 0 ? (
        <p className="lib-empty">Hali izoh yo‘q. Birinchi bo‘lib fikringizni yozing.</p>
      ) : (
        <>
          {comments.nextBefore !== null && (
            <button type="button" className="lib-text-btn lib-older" onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? "Yuklanmoqda…" : "Oldingi izohlar"}
            </button>
          )}
          <ol className="lib-comment-list">
            {comments.items.map((comment: BookComment) => {
              const isEditing = editing?.id === comment.id;
              const confirming = confirmId === comment.id;
              return (
                <li key={comment.id} className="lib-comment">
                  <span className="lib-avatar" style={{ background: avatarTone(comment.name) }} aria-hidden="true">
                    {comment.name.trim().charAt(0).toUpperCase() || "K"}
                  </span>
                  <div className="lib-comment-body">
                    <p className="lib-comment-meta">
                      <strong>{comment.name}</strong>
                      <time dateTime={isoOf(comment.createdAt)}>{relativeTimeUz(comment.createdAt)}</time>
                      {comment.editedAt && <span className="lib-edited">· tahrirlangan</span>}
                    </p>

                    {isEditing ? (
                      <form className="lib-composer lib-edit" onSubmit={saveEdit}>
                        <label className="lib-sr" htmlFor={editId}>Izohni tahrirlash</label>
                        <textarea
                          id={editId}
                          rows={3}
                          maxLength={LIBRARY_LIMITS.commentBody}
                          value={editing.text}
                          disabled={savingEdit}
                          onChange={(event) => setEditing({ id: comment.id, text: event.target.value })}
                        />
                        <div className="lib-composer-foot">
                          <button type="button" className="lib-text-btn" onClick={() => setEditing(null)} disabled={savingEdit}>
                            Bekor qilish
                          </button>
                          <button type="submit" className="button lib-send" disabled={savingEdit || !editing.text.trim()}>
                            {savingEdit ? "Saqlanmoqda…" : "Saqlash"}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <p className="lib-comment-text">{comment.body}</p>
                        {(comment.mine || comment.canDelete) && (
                          <div className="lib-comment-actions">
                            {comment.mine && (
                              <button type="button" className="lib-text-btn" onClick={() => setEditing({ id: comment.id, text: comment.body })}>
                                Tahrirlash
                              </button>
                            )}
                            {comment.canDelete && !confirming && (
                              <button type="button" className="lib-text-btn is-danger" onClick={() => remove(comment.id)}>
                                O‘chirish
                              </button>
                            )}
                            {comment.canDelete && confirming && (
                              <span className="lib-confirm" role="group" aria-label="O‘chirishni tasdiqlash">
                                <span className="lib-confirm-q">O‘chirilsinmi?</span>
                                <button
                                  type="button"
                                  className="lib-text-btn is-danger"
                                  onClick={() => remove(comment.id)}
                                  disabled={removingId === comment.id}
                                >
                                  Ha, o‘chirish
                                </button>
                                <button type="button" className="lib-text-btn" onClick={() => setConfirmId(null)} disabled={removingId === comment.id}>
                                  Yo‘q
                                </button>
                              </span>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}

      {viewer && <LoginDialog viewer={viewer} open={loginOpen} onOpenChange={setLoginOpen} />}
    </section>
  );
}
