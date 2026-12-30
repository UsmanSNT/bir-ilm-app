"use client";

import { useRef, useState } from "react";
import { Check, Copy, ExternalLink, HeartHandshake } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { detectPlatform } from "@/lib/api/config";
import { useDonation } from "@/lib/api/site-client";
import { formatCardNumber, hasDonation, type DonationSettings } from "@/shared/contract";

const DEFAULT_NOTE = "Ushbu noyob ijtimoiy loyihani ko‘ngildan chiqarib qo‘llab-quvvatlashingiz mumkin.";

/** Rekvizit kartasi: ko'rinadigan matn va nusxalanadigan qiymat alohida (masalan, bo'shliqsiz raqam). */
function CopyCard({ id, label, shown, copyValue, lines, tone }: {
  id: string;
  label: string;
  shown: string;
  copyValue: string;
  lines: (string | null)[];
  tone: "uz" | "kr";
}) {
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyValue);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard ruxsat bermasa: raqam belgilanadi, foydalanuvchi o'zi nusxalaydi.
      field.current?.focus();
      field.current?.select();
    }
  };

  return (
    <div className={`donate-card is-${tone}`}>
      <span className="donate-card-label">{label}</span>
      <div className="donate-card-row">
        <input ref={field} id={id} className="donate-card-number" readOnly value={shown} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="donate-copy" onClick={() => void copy()} aria-live="polite">
          {copied ? <><Check size={16} aria-hidden="true" /> Nusxalandi</> : <><Copy size={16} aria-hidden="true" /> Nusxalash</>}
        </button>
      </div>
      {lines.filter(Boolean).map((line) => <span key={line} className="donate-card-holder">{line}</span>)}
    </div>
  );
}

function DonationBody({ donation }: { donation: DonationSettings }) {
  return (
    <div className="donate-methods">
      {donation.cardNumber && (
        <CopyCard id="donate-card-number" tone="uz" label="O‘zbekiston · karta raqami" shown={formatCardNumber(donation.cardNumber)} copyValue={donation.cardNumber} lines={[donation.cardHolder]} />
      )}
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
      {donation.krAccount && (
        // Koreya bank ilovalari raqamni chiziqchasiz ham qabul qiladi: nusxada faqat raqamlar.
        <CopyCard id="donate-kr-account" tone="kr" label="Koreya · bank hisobi" shown={donation.krAccount} copyValue={donation.krAccount.replace(/-/g, "")} lines={[donation.krBank, donation.krHolder]} />
      )}
      <p className="donate-fine">To‘lov to‘g‘ridan-to‘g‘ri karta, bank hisobi yoki to‘lov xizmatiga o‘tadi. Bir Ilm to‘lov ma’lumotlaringizni saqlamaydi.</p>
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
          <DialogTitle className="auth-title">Noyob ijtimoiy loyihani qo‘llab-quvvatlang</DialogTitle>
          <DialogDescription className="auth-sub">{donation.note || DEFAULT_NOTE}</DialogDescription>
          {hasDonation(donation)
            ? <DonationBody donation={donation} />
            : <p className="donate-fine">Hozircha donat usullari kiritilmagan.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Google Play tashqi to'lov orqali pul yig'ishga ruxsat bermasligi mumkin: Android ilovada donat yo'q, saytda bor. */
export const donationHidden = (): boolean => detectPlatform() === "android";

/** Donat usullari kiritilgan bo'lsagina `true` — tugma va menyu bandini ko'rsatish uchun. */
export function useDonationAvailable(): boolean {
  const { value } = useDonation();
  return hasDonation(value) && !donationHidden();
}
