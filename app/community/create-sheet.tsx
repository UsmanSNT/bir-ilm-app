"use client";

import { useRef, type ComponentType } from "react";
import { ChevronRight, ImagePlus, Megaphone, Newspaper, Palette, StickyNote } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { ComposerPreset } from "./composer";

type Choice = { id: string; title: string; text: string; icon: ComponentType<{ size?: number }>; tone: string; preset: ComposerPreset };

const CHOICES: Choice[] = [
  { id: "post", title: "Post", text: "Fikr, taassurot yoki iqtibos", icon: StickyNote, tone: "iris", preset: { format: "post" } },
  { id: "photo", title: "Rasm bilan post", text: "Kitob, javon yoki o‘qish lahzasi", icon: ImagePlus, tone: "sun", preset: { format: "post", pickImages: true } },
  { id: "article", title: "Maqola", text: "Sarlavha va uzun matn", icon: Newspaper, tone: "green", preset: { format: "article" } },
  { id: "card", title: "Karta", text: "Iqtibosni chiroyli kartaga aylantiring", icon: Palette, tone: "rose", preset: { format: "card" } },
];

const ANNOUNCEMENT: Choice = { id: "announce", title: "E’lon", text: "Barcha kitobxonlarga xabar", icon: Megaphone, tone: "ink", preset: { format: "post", announce: true } };

/** «Yaratish» menyusi: telefonda pastdan chiqadigan varaq, kompyuterda oyna. Tanlov muharrirni shu turda ochadi. */
export function CreateSheet({ open, onOpenChange, moderator, onPick }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  moderator: boolean;
  onPick: (preset: ComposerPreset) => void;
}) {
  const choices = moderator ? [...CHOICES, ANNOUNCEMENT] : CHOICES;
  // Tanlovdan keyin muharrir ochiladi: fokus «+» tugmasiga qaytib, muharrirdan tortib olinmasin.
  const picked = useRef(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="create-sheet"
        showCloseButton={false}
        onCloseAutoFocus={(event) => { if (picked.current) { picked.current = false; event.preventDefault(); } }}
      >
        <span className="create-sheet-handle" aria-hidden="true" />
        <DialogTitle className="create-sheet-title">Yaratish</DialogTitle>
        <DialogDescription className="sr-only">Nima ulashmoqchisiz — turini tanlang.</DialogDescription>
        <ul className="create-sheet-list">
          {choices.map(({ id, title, text, icon: Icon, tone, preset }) => (
            <li key={id}>
              <button type="button" className="create-sheet-item" onClick={() => { picked.current = true; onPick(preset); }}>
                <span className={`create-sheet-icon is-${tone}`} aria-hidden="true"><Icon size={21} /></span>
                <span className="create-sheet-text">
                  <strong>{title}{id === "announce" && <em>moderator</em>}</strong>
                  <small>{text}</small>
                </span>
                <ChevronRight size={18} aria-hidden="true" className="create-sheet-go" />
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
