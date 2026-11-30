"use client";

import { useRef, useState } from "react";
import { Check, Copy, ExternalLink, HeartHandshake } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useDonation } from "@/lib/api/site-client";
import { formatCardNumber, hasDonation, type DonationSettings } from "@/shared/contract";

const DEFAULT_NOTE = "Har qanday miqdordagi yordamingiz uchun rahmat.";

function CardNumber({ digits, holder }: { digits: string; holder: string | null }) {
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const shown = formatCardNumber(digits);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(digits);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard ruxsat bermasa: raqam belgilanadi, foydalanuvchi o'zi nusxalaydi.
      field.current?.focus();
      field.current?.select();
    }
  };

  return (
    <div className="donate-card">
      <span className="donate-card-label">Karta raqami</span>
      <div className="donate-card-row">
        <input ref={field} id="donate-card-number" className="donate-card-number" readOnly value={shown} aria-label="Karta raqami" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="donate-copy" onClick={() => void copy()} aria-live="polite">
          {copied ? <><Check size={16} aria-hidden="true" /> Nusxalandi</> : <><Copy size={16} aria-hidden="true" /> Nusxalash</>}
        </button>
      </div>
      {holder && <span className="donate-card-holder">{holder}</span>}
    </div>
  );
}

function DonationBody({ donation }: { donation: DonationSettings }) {
  return (
    <div className="donate-methods">
      {donation.cardNumber && <CardNumber digits={donation.cardNumber} holder={donation.cardHolder} />}
      {(donation.clickUrl || donation.paymeUrl) && (
        <div className="donate-links">
          {donation.clickUrl && (
            <a className="donate-link is-click" href={donation.clickUrl} target="_blank" rel="noopener noreferrer">
              Click orqali <ExternalLink size={15} aria-hidden="true" />
            </a>
          )}
          {donation.paymeUrl && (
            <a className="donate-link is-payme" href={donation.paymeUrl} target="_blank" rel="noopener noreferrer">
              Payme orqali <ExternalLink size={15} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
      <p className="donate-fine">To‘lov to‘g‘ridan-to‘g‘ri karta yoki to‘lov xizmatiga o‘tadi. Bir Ilm to‘lov ma’lumotlaringizni saqlamaydi.</p>
    </div>
  );
}

/** Donat oynasi: rekvizitlar admin sozlamalaridan; faqat kiritilgan usullar ko'rinadi. */
export function DonationDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { value: donation } = useDonation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="auth-dialog donate-dialog" onOpenAutoFocus={(e) => e.preventDefault()}>
        <div className="auth-peshtoq" aria-hidden="true">
          <span className="auth-seal donate-seal"><HeartHandshake size={30} strokeWidth={1.8} /></span>
        </div>
        <div className="auth-body">
          <DialogTitle className="auth-title">Bir Ilm’ni qo‘llab-quvvatlang</DialogTitle>
          <DialogDescription className="auth-sub">{donation.note || DEFAULT_NOTE}</DialogDescription>
          {hasDonation(donation)
            ? <DonationBody donation={donation} />
            : <p className="donate-fine">Hozircha donat usullari kiritilmagan.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Donat usullari kiritilgan bo'lsagina `true` — tugma va menyu bandini ko'rsatish uchun. */
export function useDonationAvailable(): boolean {
  const { value } = useDonation();
  return hasDonation(value);
}
