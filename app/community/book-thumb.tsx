"use client";

import type { CSSProperties } from "react";
import { coverTones } from "@/lib/book-cover";

/** Kichik muqova: yuklangan rasm bo'lsa rasm, bo'lmasa kitob rangidagi gradient. Bezak — ekran o'quvchidan yashirin. */
export function BookThumb({ title, coverUrl, color, className }: { title: string; coverUrl: string | null; color: string; className?: string }) {
  const tones = coverTones(color);
  const style = { "--thumb-top": tones.top, "--thumb-bottom": tones.bottom, "--thumb-ink": tones.ink } as CSSProperties;
  return (
    <span className={`book-thumb${className ? ` ${className}` : ""}`} style={style} aria-hidden="true">
      {coverUrl
        // eslint-disable-next-line @next/next/no-img-element -- katalog muqovasi, tashqi manzil bo'lishi mumkin
        ? <img src={coverUrl} alt="" loading="lazy" />
        : <span>{title}</span>}
    </span>
  );
}
