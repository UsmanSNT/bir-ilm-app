"use client";

import { Facebook, Instagram, Telegram, YouTube } from "./brand-icons";
import { useSiteLinks } from "@/lib/api/site-client";
import { SOCIAL_KEYS, SOCIAL_LABELS, type SocialKey } from "@/shared/contract";

const ICONS = { telegram: Telegram, youtube: YouTube, instagram: Instagram, facebook: Facebook } as const;

/**
 * Bir Ilm'ning Telegram, YouTube, Instagram va Facebook sahifalariga o'tish.
 * card — katta karta; footer — sahifa oxiridagi kichik belgilar; inline — belgi va nomi.
 * Nomi doim `aria-label` va `title`da. Havolalar admin paneldan kiritiladi; hech biri bo'lmasa, blok ko'rinmaydi.
 */
export default function SocialLinks({ variant = "card" }: { variant?: "card" | "inline" | "footer" }) {
  const { value: links } = useSiteLinks();
  const active = SOCIAL_KEYS.filter((key): key is SocialKey => Boolean(links[key]));
  if (!active.length) return null;
  return (
    <section className={`social-links social-links-${variant}${variant === "card" ? " naqsh-card" : ""}`} aria-label="Bir Ilm ijtimoiy tarmoqlarda">
      <ul>
        {active.map((key) => {
          const Icon = ICONS[key];
          return (
            <li key={key}>
              <a className={`social-link is-${key}`} href={links[key]} target="_blank" rel="noopener noreferrer" aria-label={`Bir Ilm — ${SOCIAL_LABELS[key]}`} title={SOCIAL_LABELS[key]}>
                <Icon size={variant === "card" ? 22 : variant === "footer" ? 16 : 19} aria-hidden="true" />
                {variant === "inline" && <span>{SOCIAL_LABELS[key]}</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
