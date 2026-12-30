"use client";

import { UserCheck, UserPlus } from "lucide-react";
import { absoluteUrl } from "@/lib/api/config";
import { RoleBadge } from "../role-badge";
import type { Reader } from "../social-types";

/** Lentadagi «Kitobxonlar bilan tanishing» qatori: faol kitobxonlar, obuna holati tugmada ko'rinadi. */
export function ReaderSuggestions({ readers, following, busy, canFollow, onFollow, onOpen }: {
  readers: Reader[];
  following: string[];
  busy: boolean;
  /** Hisob bo'lmasa tugma o'chiq (server baribir rad etadi). */
  canFollow: boolean;
  onFollow: (id: string, follow: boolean) => void;
  onOpen: (id: string) => void;
}) {
  if (readers.length < 2) return null;
  return (
    <section className="z-suggest" aria-labelledby="z-suggest-title">
      <h3 id="z-suggest-title">Kitobxonlar bilan tanishing</h3>
      <ul className="z-suggest-list">
        {readers.map((reader) => {
          const followed = following.includes(reader.id);
          return (
            <li key={reader.id} className="z-suggest-card">
              <button type="button" className="z-suggest-who" onClick={() => onOpen(reader.id)} aria-label={`${reader.name} postlari`}>
                <span className="reader-avatar z-suggest-avatar" aria-hidden="true">
                  {reader.avatarUrl
                    // eslint-disable-next-line @next/next/no-img-element -- foydalanuvchi avatari, tashqi manzil bo'lishi mumkin
                    ? <img src={absoluteUrl(reader.avatarUrl)} alt="" referrerPolicy="no-referrer" loading="lazy" />
                    : reader.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="name-with-role"><strong>{reader.name}</strong><RoleBadge role={reader.role} size={15} /></span>
                <small>{reader.posts} post · {reader.followers} kuzatuvchi</small>
              </button>
              <button
                type="button"
                className="z-suggest-follow"
                aria-pressed={followed}
                disabled={busy || !canFollow}
                onClick={() => onFollow(reader.id, !followed)}
              >
                {followed ? <UserCheck size={15} aria-hidden="true" /> : <UserPlus size={15} aria-hidden="true" />}
                {followed ? "Obunadasiz" : "Obuna bo‘lish"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
