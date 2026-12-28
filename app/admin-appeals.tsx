"use client";

/** Admin: kelgan shikoyat va murojaatlar — do'konlar haqida (Market) yoki Bir Ilm sayti haqida, u yerda post shikoyatlari ham. */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Flag, MessageCircle, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { fetchAdminAppeals, handleAppeal } from "@/lib/api/admin-center-client";
import { APPEAL_KIND_LABELS, APPEAL_LIMITS, type AdminAppeal, type AdminAppeals as Appeals, type AppealScope } from "@/shared/contract";
import { AdminTabs, adminTime, errorText } from "./admin-kit";
import type { SocialData } from "./social-types";

type Tab = "new" | "closed" | "posts";
const HINTS: Record<AppealScope, string> = {
  shop: "Xaridorlar do‘kon sahifasidan yuborgan shikoyat va murojaatlar. Do‘kon xodimlari buni ko‘rmaydi.",
  site: "Foydalanuvchilar menyudagi «Murojaat va shikoyat» orqali Bir Ilm haqida yozganlari.",
};

export default function AdminAppeals({ scope, onChanged, onOpenPost }: { scope: AppealScope; onChanged: () => void; onOpenPost: (postId: string) => void }) {
  const [tab, setTab] = useState<Tab>("new");
  const [data, setData] = useState<{ tab: Tab; appeals: Appeals } | null>(null);
  const [posts, setPosts] = useState<SocialData["posts"] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const [appeals, reported] = await Promise.all([
        fetchAdminAppeals(scope, tab === "closed" ? "closed" : "new"),
        scope === "site" ? reportedPosts() : null,
      ]);
      setData({ tab, appeals });
      setPosts(reported);
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [scope, tab]);
  useEffect(() => {
    // Yuklash holati faqat javob kelganda o'zgaradi.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function handle(appeal: AdminAppeal, status: "new" | "closed", reply = "") {
    try {
      await handleAppeal(appeal.id, { status, reply });
      toast.success(status === "new" ? "Qayta ochildi" : reply ? "Javob yuborildi" : "Yopildi");
      await load();
      onChanged();
    } catch (e) {
      toast.error(errorText(e));
    }
  }
  async function dismiss(postId: string) {
    try {
      const response = await fetch("/api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "dismissReports", postId }) });
      if (!response.ok) throw new Error("Shikoyat yopilmadi.");
      toast.success("Shikoyat yopildi — post qoldi.");
      await load();
      onChanged();
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const counts = data?.appeals.counts;
  const items = data?.tab === tab ? data.appeals.items : null;
  return (
    <div className="admin-panel">
      <AdminTabs
        label="Murojaatlar holati"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "new", label: "Yangi", count: counts?.new },
          { id: "closed", label: "Ko‘rib chiqilgan", count: counts?.closed },
          ...(scope === "site" ? [{ id: "posts" as const, label: "Post shikoyatlari", count: posts?.length }] : []),
        ]}
      />
      <p className="admin-hint">{tab === "posts" ? "Gurungdagi postlar ustidan kelgan shikoyatlar." : HINTS[scope]}</p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {!data && !error && <p className="admin-empty">Yuklanmoqda…</p>}
      {tab === "posts" ? (
        posts && (!posts.length ? <p className="admin-empty">Shikoyat tushgan post yo‘q.</p> : (
          <ul className="admin-appeals">
            {posts.map((post) => (
              <li key={post.id}>
                <header><span className="admin-level is-high"><Flag size={12} aria-hidden="true" />{post.reports} ta shikoyat</span><strong>{post.name}</strong><time>{adminTime(post.createdAt)}</time></header>
                <p>{post.title || post.body.slice(0, 300) || "Rasmli post"}</p>
                <footer>
                  <button type="button" className="admin-btn is-primary" onClick={() => onOpenPost(post.id)}>Postni ochish</button>
                  <button type="button" className="admin-btn" onClick={() => void dismiss(post.id)}>Shikoyatni yopish</button>
                </footer>
              </li>
            ))}
          </ul>
        ))
      ) : items && (!items.length ? <p className="admin-empty">{tab === "new" ? "Yangi murojaat yo‘q." : "Hali ko‘rib chiqilgani yo‘q."}</p> : (
        <ul className="admin-appeals">{items.map((appeal) => <AppealRow key={appeal.id} appeal={appeal} onHandle={handle} />)}</ul>
      ))}
    </div>
  );
}

async function reportedPosts(): Promise<SocialData["posts"]> {
  const response = await fetch("/api/social?scope=reported");
  if (!response.ok) throw new Error("Post shikoyatlari yuklanmadi.");
  return ((await response.json()) as SocialData).posts;
}

function AppealRow({ appeal, onHandle }: { appeal: AdminAppeal; onHandle: (appeal: AdminAppeal, status: "new" | "closed", reply?: string) => Promise<void> }) {
  const [reply, setReply] = useState("");
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (status: "new" | "closed", text = "") => { setBusy(true); await onHandle(appeal, status, text); setBusy(false); };
  const submit = (e: FormEvent) => { e.preventDefault(); if (reply.trim()) void run("closed", reply.trim()); };
  return (
    <li>
      <header>
        <span className={`admin-level${appeal.kind === "complaint" ? " is-high" : ""}`}>{APPEAL_KIND_LABELS[appeal.kind]}</span>
        <strong>{appeal.userName || "Kitobxon"}{appeal.username ? ` · @${appeal.username}` : ""}</strong>
        <time>{adminTime(appeal.createdAt)}</time>
      </header>
      {appeal.shopName && <small className="admin-meta">Do‘kon: <b>{appeal.shopName}</b></small>}
      <p>{appeal.body}</p>
      {appeal.reply && <blockquote><small>Javobingiz</small>{appeal.reply}</blockquote>}
      {appeal.status === "closed" && appeal.handledAt && <small className="admin-meta">{appeal.reply ? "Javob berdi" : "Yopdi"}: {appeal.handledByName ?? "admin"}, {adminTime(appeal.handledAt)}</small>}
      {writing && (
        <form className="admin-reply" onSubmit={submit}>
          <textarea rows={3} autoFocus maxLength={APPEAL_LIMITS.reply} value={reply} onChange={(e) => setReply(e.target.value)} aria-label="Javob matni" placeholder="Javobingiz foydalanuvchining bildirishnomalarida chiqadi" />
          <div>
            <button type="button" className="admin-btn" disabled={busy} onClick={() => setWriting(false)}>Bekor qilish</button>
            <button type="submit" className="admin-btn is-primary" disabled={busy || !reply.trim()}>Yuborish</button>
          </div>
        </form>
      )}
      {!writing && (
        <footer>
          {appeal.status === "new" ? (
            <>
              <button type="button" className="admin-btn is-primary" disabled={busy} onClick={() => setWriting(true)}><MessageCircle size={14} aria-hidden="true" />Javob berish</button>
              <button type="button" className="admin-btn" disabled={busy} onClick={() => void run("closed")}><Check size={14} aria-hidden="true" />Javobsiz yopish</button>
            </>
          ) : <button type="button" className="admin-btn" disabled={busy} onClick={() => void run("new")}><RotateCcw size={14} aria-hidden="true" />Qayta ochish</button>}
        </footer>
      )}
    </li>
  );
}
