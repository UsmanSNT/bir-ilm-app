"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { absoluteUrl } from "@/lib/api/config";
import type { UserRole } from "@/shared/contract/roles";
import { RoleBadge } from "../role-badge";

type FoundReader = { id: string; name: string; bio: string; avatarUrl: string | null; posts: number; followers: number; role?: UserRole };

const DEBOUNCE_MS = 300;
const MIN_LENGTH = 2;

/** Kitobxonlarni ism bo'yicha izlash: natijada obuna tugmasi va muallif postlariga o'tish. */
export function ReaderSearch({ open, onOpenChange, renderFollow, onOpenAuthor }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  renderFollow: (id: string) => ReactNode;
  onOpenAuthor: (id: string) => void;
}) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<FoundReader[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");

  const query = term.trim();
  const active = query.length >= MIN_LENGTH;

  useEffect(() => {
    if (!active) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setStatus("loading");
      fetch(`/api/social?${new URLSearchParams({ search: query })}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ readers: FoundReader[] }>) : Promise.reject(new Error(String(r.status)))))
        .then((body) => { setResults(body.readers); setStatus("done"); })
        .catch(() => { if (!ctrl.signal.aborted) setStatus("error"); });
    }, DEBOUNCE_MS);
    return () => { ctrl.abort(); window.clearTimeout(timer); };
  }, [query, active]);

  const shown = active ? results : [];

  return (
    <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) { setTerm(""); setResults([]); setStatus("idle"); } }}>
      <DialogContent className="reader-search" showCloseButton={false}>
        <DialogTitle className="sr-only">Kitobxonlarni izlash</DialogTitle>
        <DialogDescription className="sr-only">Ism bo‘yicha izlang va obuna bo‘ling.</DialogDescription>
        <div className="reader-search-bar">
          <Search size={18} aria-hidden="true" />
          <input
            id="reader-search-input"
            type="search"
            inputMode="search"
            autoComplete="off"
            enterKeyHint="search"
            autoFocus
            maxLength={40}
            placeholder="Kitobxon ismi…"
            aria-label="Kitobxon ismi"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          <button type="button" className="reader-search-close" aria-label="Yopish" onClick={() => onOpenChange(false)}><X size={18} /></button>
        </div>
        <div className="reader-search-list" aria-live="polite">
          {!active && <p className="reader-search-hint">Kamida {MIN_LENGTH} ta harf yozing.</p>}
          {active && status === "loading" && !shown.length && <p className="reader-search-hint">Izlanmoqda…</p>}
          {active && status === "error" && <p className="reader-search-hint" role="alert">Izlab bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring.</p>}
          {active && status === "done" && !shown.length && <p className="reader-search-hint">«{query}» bo‘yicha kitobxon topilmadi.</p>}
          {shown.map((reader) => (
            <div className="reader-search-row" key={reader.id}>
              <button type="button" className="reader-search-who" onClick={() => { onOpenAuthor(reader.id); onOpenChange(false); }}>
                <span className="reader-avatar">
                  {reader.avatarUrl
                    // eslint-disable-next-line @next/next/no-img-element -- foydalanuvchi avatari, tashqi manzil bo'lishi mumkin
                    ? <img src={absoluteUrl(reader.avatarUrl)} alt="" referrerPolicy="no-referrer" />
                    : reader.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="reader-search-text">
                  <span className="name-with-role"><strong>{reader.name}</strong><RoleBadge role={reader.role} /></span>
                  <small>{reader.posts} post · {reader.followers} kuzatuvchi</small>
                </span>
              </button>
              {renderFollow(reader.id)}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
