"use client";

import { useEffect, useState } from "react";
import { ChevronRight, GalleryHorizontalEnd, Heart, MessageCircle, PenLine } from "lucide-react";
import { absoluteUrl } from "@/lib/api/config";
import { RoleBadge } from "./role-badge";
import type { ReadingPost, SocialData } from "./social-types";

const PREVIEW_COUNT = 3;

type State = { status: "loading" } | { status: "ready"; posts: ReadingPost[] } | { status: "error" };

function likesOf(post: ReadingPost): number {
  return post.reactions.reduce((sum, reaction) => sum + reaction.count, 0);
}

/** Muqova: albomdagi birinchi rasm, albom bo'lmasa — matn ichidagi birinchi rasm. Video muqova qilinmaydi. */
function coverOf(post: ReadingPost): { url: string; count: number } | null {
  const album = post.attachments.flatMap((id) => post.media.filter((item) => item.id === id));
  const images = (album.length ? album : post.media).filter((item) => item.kind === "image");
  const first = images[0];
  return first ? { url: absoluteUrl(first.url), count: album.length } : null;
}

/** Bosh sahifada Gurungning eng ommabop postlari (lenta bilan bir xil saralash). Bosilsa — o'sha post ochiladi. */
export function HomeFeedPreview({ onOpenPost, onOpenCommunity }: {
  onOpenPost: (postId: string) => void;
  onOpenCommunity: () => void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/social?scope=all&sort=hot", { signal: ctrl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<SocialData>) : Promise.reject(new Error(String(r.status)))))
      .then((data) => setState({ status: "ready", posts: data.posts.slice(0, PREVIEW_COUNT) }))
      .catch(() => { if (!ctrl.signal.aborted) setState({ status: "error" }); });
    return () => ctrl.abort();
  }, []);

  // Server ishlamasa bo'lim umuman ko'rsatilmaydi: bosh sahifa bo'sh xato bilan to'lmasin.
  if (state.status === "error") return null;

  return (
    <section className="h-feed" aria-labelledby="h-feed-title">
      <div className="m-section-head">
        <h2 id="h-feed-title">Kitobxonlar nima deydi</h2>
        <button type="button" onClick={onOpenCommunity}>Gurung <ChevronRight size={16} /></button>
      </div>
      {state.status === "loading" && <p className="h-feed-note" role="status">Postlar yuklanmoqda…</p>}
      {state.status === "ready" && !state.posts.length && (
        <button type="button" className="h-feed-empty" onClick={onOpenCommunity}>
          <PenLine size={20} aria-hidden="true" />
          <span><strong>Gurungda hali post yo‘q</strong><small>O‘qiganingiz haqida birinchi bo‘lib yozing.</small></span>
        </button>
      )}
      {state.status === "ready" && state.posts.length > 0 && (
        <div className="h-feed-list">
          {state.posts.map((post) => (
            <button key={post.id} type="button" className="h-post" onClick={() => onOpenPost(post.id)}>
              {(() => {
                const cover = coverOf(post);
                return cover && (
                  <span className="h-post-cover">
                    {/* eslint-disable-next-line @next/next/no-img-element -- foydalanuvchi yuklagan rasm, server o'zi beradi */}
                    <img src={cover.url} alt="" loading="lazy" decoding="async" />
                    {cover.count > 1 && (
                      <em className="h-post-count" role="img" aria-label={`${cover.count} ta rasm`}>
                        <GalleryHorizontalEnd size={15} strokeWidth={2.2} aria-hidden="true" />
                      </em>
                    )}
                  </span>
                );
              })()}
              <span className="h-post-who">
                <span className="reader-avatar h-post-avatar">
                  {post.avatarUrl
                    // eslint-disable-next-line @next/next/no-img-element -- foydalanuvchi avatari, tashqi manzil bo'lishi mumkin
                    ? <img src={absoluteUrl(post.avatarUrl)} alt="" referrerPolicy="no-referrer" />
                    : post.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="h-post-meta"><span className="name-with-role"><strong>{post.name}</strong><RoleBadge role={post.role} size={15} /></span>{post.book && <small>{post.book}</small>}</span>
              </span>
              <span className="h-post-text">{post.title || post.body}</span>
              <span className="h-post-stats">
                <span><Heart size={14} aria-hidden="true" />{likesOf(post)}</span>
                <span><MessageCircle size={14} aria-hidden="true" />{post.replies.length}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
