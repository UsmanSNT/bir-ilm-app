"use client";

/**
 * Book Store'ning umumiy qismlari (D uslubi): sarlavha paneli, bo'lim yorlig'i, karta, menyu qatori,
 * almashtirgich, narx belgisi va bo'sh holat. Hamma do'kon ekranlari shu bloklardan yig'iladi.
 */
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, ShoppingBag, type LucideIcon } from "lucide-react";
import { formatPrice, priceOf, type StoreBook } from "@/shared/contract";

export type Tone = "lojuvard" | "firuza" | "tilla" | "anor" | "kulrang";

/** Ekran sarlavhasi: chapda orqaga tugmasi (bo'lsa), o'rtada nom, o'ngda amallar. */
export function TopBar({ title, sub, onBack, right, large = false }: { title: ReactNode; sub?: ReactNode; onBack?: () => void; right?: ReactNode; large?: boolean }) {
  return (
    <header className={`sd-top${large ? " is-large" : ""}${onBack ? " has-back" : ""}`}>
      {onBack && <button type="button" className="sd-icon" onClick={onBack} aria-label="Orqaga" title="Orqaga"><ChevronLeft size={24} /></button>}
      <div className="sd-top-title">
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="sd-top-right">{right}</div>
    </header>
  );
}

/** Sarlavhadagi dumaloq belgi tugmasi (savat, chat, sozlamalar); `badge` — qizil son. */
export function IconButton({ icon: Icon, label, onClick, badge, tone }: { icon: LucideIcon; label: string; onClick: () => void; badge?: number; tone?: Tone }) {
  return (
    <button type="button" className={`sd-icon${tone ? ` is-${tone}` : ""}`} onClick={onClick} aria-label={badge ? `${label}, ${badge}` : label} title={label}>
      <Icon size={21} />
      {!!badge && <b className="sd-badge">{badge > 99 ? "99+" : badge}</b>}
    </button>
  );
}

export function Label({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="sd-label"><span>{children}</span>{action}</div>;
}

export function Card({ children, className = "", as: Tag = "section", label }: { children: ReactNode; className?: string; as?: "section" | "div" | "article"; label?: string }) {
  return <Tag className={`sd-card ${className}`} aria-label={label}>{children}</Tag>;
}

/** Menyu qatori: belgi, nom (ostida izoh), o'ngda qiymat yoki son va o'q. */
export function Row({ icon: Icon, tone = "kulrang", title, sub, value, badge, onClick, right, danger }: {
  icon?: LucideIcon; tone?: Tone; title: ReactNode; sub?: ReactNode; value?: ReactNode; badge?: number;
  onClick?: () => void; right?: ReactNode; danger?: boolean;
}) {
  const body = (
    <>
      {Icon && <span className={`sd-row-icon is-${tone}`}><Icon size={17} /></span>}
      <span className="sd-row-text"><strong>{title}</strong>{sub && <small>{sub}</small>}</span>
      {value !== undefined && value !== null && value !== "" && <span className="sd-row-value">{value}</span>}
      {!!badge && <b className="sd-count">{badge > 99 ? "99+" : badge}</b>}
      {right ?? (onClick ? <ChevronRight size={17} className="sd-row-chev" aria-hidden="true" /> : null)}
    </>
  );
  return onClick
    ? <button type="button" className={`sd-row${danger ? " is-danger" : ""}`} onClick={onClick}>{body}</button>
    : <div className={`sd-row${danger ? " is-danger" : ""}`}>{body}</div>;
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="sd-switch" disabled={disabled} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

/** Qatorli almashtirgich: nom, izoh va o'ngda switch. */
export function SwitchRow({ title, sub, checked, onChange, disabled }: { title: string; sub?: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return <Row title={title} sub={sub} right={<Switch checked={checked} onChange={onChange} label={title} disabled={disabled} />} />;
}

export function Chip({ children, tone = "firuza" }: { children: ReactNode; tone?: Tone }) {
  return <span className={`sd-chip is-${tone}`}>{children}</span>;
}

/** Segment tugmalari (davr, filtr, yetkazish usuli). */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, ReactNode])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="sd-seg" role="tablist" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}>{text}</button>
      ))}
    </div>
  );
}

/** Narx: chegirma bo'lsa — yangi narx, eski narx chizilgan va foiz. */
export function Price({ book, size = "md" }: { book: Pick<StoreBook, "price" | "salePrice">; size?: "sm" | "md" | "lg" }) {
  const now = priceOf(book);
  const off = book.salePrice > 0 && book.price > 0 ? Math.round((1 - book.salePrice / book.price) * 100) : 0;
  return (
    <span className={`sd-price is-${size}`}>
      <strong>{formatPrice(now)}</strong>
      {off > 0 && <><s>{formatPrice(book.price)}</s><em>−{off}%</em></>}
    </span>
  );
}

/** Ombor holati: tugagan yoki oz qolgan bo'lsa ko'rsatiladi. */
export function StockNote({ stock }: { stock: number | null }) {
  if (stock === null || stock > 5) return null;
  if (stock === 0) return <span className="sd-stock is-out">Tugagan</span>;
  return <span className="sd-stock">Omborda {stock} ta qoldi</span>;
}

export function Empty({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="sd-empty">
      <span className="sd-empty-icon"><Icon size={26} /></span>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Loading({ text = "Yuklanmoqda…" }: { text?: string }) {
  return <p className="sd-note" role="status">{text}</p>;
}

/** Bugun bo'lsa soat, aks holda kun.oy. */
export function shortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
}

export const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });

/** Ism bosh harfi (avatar uchun). */
export const initialOf = (name: string) => (name.trim().slice(0, 1) || "K").toUpperCase();

/** Savat tugmasi: oq doira, firuza ikonka va soni bilan nishon. */
export function CartButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button type="button" className="sd-cart" onClick={onClick} aria-label={count ? `Savat, ${count} ta kitob` : "Savat"} title="Savat">
      <ShoppingBag size={21} strokeWidth={2.1} aria-hidden />
      {count > 0 && <b>{count > 99 ? "99+" : count}</b>}
    </button>
  );
}
