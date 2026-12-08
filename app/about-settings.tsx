"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import AdminAbout from "./admin-about";
import AdminTeam from "./admin-team";
import { AdminJourney } from "./admin-journey";
import { useInnerHeader } from "./inner-header";

type Section = "about" | "team" | "books";
const SECTIONS: readonly (readonly [Section, string])[] = [
  ["about", "Matn va video"],
  ["team", "Jamoa"],
  ["books", "O‘tgan kitoblar"],
];

/**
 * Admin: «Biz haqimizda» sozlamalari bitta joyda — matn va video, jamoa, o'tgan kitoblar.
 * Ichki ko'rinish (a'zo yoki kitob formasi) ochilganda bo'limlar qatori yashirinadi, navbar esa o'sha formaniki bo'ladi.
 */
export default function AboutSettings({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState<Section>("about");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  useInnerHeader({ title: "Biz haqimizda", onBack: onClose }, 1);

  // Bo'limlar qatori: chap/o'ng o'qlar, Home va End (WAI-ARIA tabs).
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = SECTIONS.findIndex(([id]) => id === section);
    const next =
      event.key === "ArrowRight" ? (index + 1) % SECTIONS.length
      : event.key === "ArrowLeft" ? (index - 1 + SECTIONS.length) % SECTIONS.length
      : event.key === "Home" ? 0
      : event.key === "End" ? SECTIONS.length - 1
      : null;
    if (next === null) return;
    event.preventDefault();
    setSection(SECTIONS[next][0]);
    tabs.current[next]?.focus();
  };

  return (
    <div className="abs">
      <div className="abs-tabs" role="tablist" aria-label="Sozlamalar bo‘limlari" onKeyDown={onKeyDown}>
        {SECTIONS.map(([id, label], index) => (
          <button
            key={id}
            ref={(node) => { tabs.current[index] = node; }}
            type="button"
            role="tab"
            id={`abs-tab-${id}`}
            aria-selected={section === id}
            aria-controls={`abs-panel-${id}`}
            tabIndex={section === id ? 0 : -1}
            onClick={() => setSection(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="abs-panel" role="tabpanel" id={`abs-panel-${section}`} aria-labelledby={`abs-tab-${section}`}>
        {section === "about" ? <AdminAbout onBack={onClose} /> : section === "team" ? <AdminTeam /> : <AdminJourney />}
      </div>
    </div>
  );
}
