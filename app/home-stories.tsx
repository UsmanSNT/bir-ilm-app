"use client";

import type { LucideIcon } from "lucide-react";

export type StoryTone = "lojuvard" | "firuza" | "tilla" | "anor" | "siyoh";

export type StoryItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  tone: StoryTone;
  /** Qisqa belgi (masalan «yangi», «jonli»): doira ostida chiqadi. */
  badge?: string;
  /** Ko'rib bo'lingan — halqa kulrang (yangi narsa yo'q). */
  seen?: boolean;
  onClick: () => void;
};

/**
 * Bosh sahifa tepasidagi «Bugun» doiralari — Bir Ilm'ning rasmiy xabarlari (Instagram stories kabi).
 * Kitobxonlarning postlari bilan aralashmaydi: e'lon, hafta kitobi, suhbat, viktorina, kun hikmati.
 */
export function HomeStories({ items }: { items: StoryItem[] }) {
  return (
    <nav className="h-stories" aria-label="Bugun Bir Ilm'da">
      {items.map(({ id, label, icon: Icon, tone, badge, seen, onClick }) => (
        <button key={id} type="button" className={`h-story${seen ? " is-seen" : ""}`} onClick={onClick} aria-label={badge ? `${label}: ${badge}` : label}>
          <span className="h-story-ring">
            <span className={`h-story-face h-tone-${tone}`}><Icon size={22} strokeWidth={1.9} aria-hidden="true" /></span>
            {badge && <em className="h-story-badge">{badge}</em>}
          </span>
          <span className="h-story-label">{label}</span>
        </button>
      ))}
    </nav>
  );
}
