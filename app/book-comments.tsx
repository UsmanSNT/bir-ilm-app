"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Flag, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { LIBRARY_LIMITS, type BookComment, type Viewer } from "@/shared/contract";
import { useBookComments } from "@/lib/api/books-client";
import { parseServerTime, relativeTimeUz } from "@/lib/format-time";
import { avatarLetter, avatarTone } from "@/lib/avatar-tone";
import { RoleBadge } from "./role-badge";
import { LoginDialog } from "./login-dialog";
import ReportDialog, { type Reported } from "./report-dialog";

/** Bosilgan tugma yo'qolganda fokus o'tadigan joy: `${izohId}:${joy}`. */
type FocusKey = `${number}:${"edit" | "delete" | "keep" | "field"}`;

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
  const [reported, setReported] = useState<Reported | null>(null);
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const headingId = useId();
  const fieldId = useId();
  const editId = useId();
  // Amal tugmasi yo'qolganda (forma/tasdiq ochilib-yopilganda) fokus mantiqiy joyga o'tadi.
  const focusables = useRef(new Map<FocusKey, HTMLElement>());
  const pendingFocus = useRef<FocusKey | null>(null);
  const focusRef = (key: FocusKey) => (el: HTMLElement | null) => {
    if (el) focusables.current.set(key, el);
    else focusables.current.delete(key);
  };
  const editingId = editing?.id ?? null;

  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    focusables.current.get(key)?.focus();
  }, [editingId, confirmId]);

  const startEdit = (comment: BookComment) => {
    pendingFocus.current = `${comment.id}:field`;
    setConfirmId(null);
    setEditing({ id: comment.id, text: comment.body });
  };
  const cancelEdit = (commentId: number) => {
    pendingFocus.current = `${commentId}:edit`;
    setEditing(null);
  };
  const askDelete = (commentId: number, open: boolean) => {
    pendingFocus.current = `${commentId}:${open ? "keep" : "delete"}`;
    setConfirmId(open ? commentId : null);
  };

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
      pendingFocus.current = `${editing.id}:edit`;
      setEditing(null);
      toast.success("Izoh tahrirlandi");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Izoh tahrirlanmadi.");
    } finally {
      setSavingEdit(false);
    }
  }

  /** Tasdiqdan keyin chaqiriladi (savat → «Izoh o'chirilsinmi?» → «O'chirish»). */
  async function remove(commentId: number) {
    if (removingId !== null) return;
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
                    {avatarLetter(comment.name)}
                  </span>
                  <div className="lib-comment-body">
                    <div className="lib-comment-meta">
                      <span className="lib-comment-who">
                        <strong>{comment.name}</strong>
                        <RoleBadge role={comment.role} size={15} explain />
                        <time dateTime={isoOf(comment.createdAt)}>{relativeTimeUz(comment.createdAt)}</time>
                        {comment.editedAt && <span className="lib-edited">· tahrirlangan</span>}
                      </span>
                      {!isEditing && !confirming && (comment.mine || comment.canDelete || viewer?.signedIn) && (
                        <span className="lib-comment-actions">
                          {!comment.mine && viewer?.signedIn && (
                            <button type="button" className="lib-icon-btn" aria-label="Izoh ustidan shikoyat" title="Shikoyat qilish" onClick={() => setReported({ target: "bookComment", id: String(comment.id), name: comment.name })}>
                              <Flag size={16} aria-hidden="true" />
                            </button>
                          )}
                          {comment.mine && (
                            <button
                              ref={focusRef(`${comment.id}:edit`)}
                              type="button"
                              className="lib-icon-btn"
                              aria-label="Izohni tahrirlash"
                              title="Tahrirlash"
                              onClick={() => startEdit(comment)}
                            >
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                          )}
                          {comment.canDelete && (
                            <button
                              ref={focusRef(`${comment.id}:delete`)}
                              type="button"
                              className="lib-icon-btn is-danger"
                              aria-label="Izohni o‘chirish"
                              title="O‘chirish"
                              onClick={() => askDelete(comment.id, true)}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          )}
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <form className="lib-composer lib-edit" onSubmit={saveEdit}>
                        <label className="lib-sr" htmlFor={editId}>Izohni tahrirlash</label>
                        <textarea
                          ref={focusRef(`${comment.id}:field`)}
                          id={editId}
                          rows={3}
                          maxLength={LIBRARY_LIMITS.commentBody}
                          value={editing.text}
                          disabled={savingEdit}
                          onChange={(event) => setEditing({ id: comment.id, text: event.target.value })}
                        />
                        <div className="lib-composer-foot">
                          <span className="lib-counter">{editing.text.length}/{LIBRARY_LIMITS.commentBody}</span>
                          <button type="button" className="lib-text-btn" onClick={() => cancelEdit(comment.id)} disabled={savingEdit}>
                            Bekor qilish
                          </button>
                          <button type="submit" className="button lib-send" disabled={savingEdit || !editing.text.trim()}>
                            {savingEdit ? "Saqlanmoqda…" : "Saqlash"}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <p className="lib-comment-text">{comment.body}</p>
                    )}

                    {confirming && (
                      <div className="lib-confirm" role="group" aria-label="O‘chirishni tasdiqlash">
                        <span className="lib-confirm-q">Izoh o‘chirilsinmi?</span>
                        <button
                          ref={focusRef(`${comment.id}:keep`)}
                          type="button"
                          className="lib-text-btn"
                          onClick={() => askDelete(comment.id, false)}
                          disabled={removingId === comment.id}
                        >
                          Bekor qilish
                        </button>
                        <button
                          type="button"
                          className="lib-danger-btn"
                          onClick={() => remove(comment.id)}
                          disabled={removingId === comment.id}
                        >
                          {removingId === comment.id ? "O‘chirilmoqda…" : "O‘chirish"}
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}

      <ReportDialog item={reported} onClose={() => setReported(null)} />
      {viewer && <LoginDialog viewer={viewer} open={loginOpen} onOpenChange={setLoginOpen} />}
    </section>
  );
}
