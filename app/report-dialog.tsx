"use client";

/** Kitobxon, izoh yoki sharh ustidan shikoyat; xohlasa — muallifni bloklash ham shu yerda. */
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { sendReport } from "@/lib/api/safety-client";
import { REPORT_LIMITS, type ReportTarget } from "@/shared/contract";

export type Reported = { target: ReportTarget; id: string; name: string };

export default function ReportDialog({ item, onClose }: { item: Reported | null; onClose: () => void }) {
  return (
    <Dialog open={item !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="safety-dialog">
        {item && <ReportForm item={item} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ReportForm({ item, onClose }: { item: Reported; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [block, setBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await sendReport({ target: item.target, id: item.id, reason, block });
      toast.success(block ? `Shikoyat yuborildi, ${item.name} bloklandi.` : "Shikoyatingiz adminlarga yuborildi.");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yuborilmadi.");
      setBusy(false);
    }
  }

  return (
    <form className="pw-form" onSubmit={(e) => void submit(e)}>
      <DialogTitle>Shikoyat qilish</DialogTitle>
      <DialogDescription>{item.name} ustidan. Shikoyatni Bir Ilm adminlari ko‘radi, kitobxonga kim yozgani aytilmaydi.</DialogDescription>
      <label className="pw-field" htmlFor="report-reason"><span>Sabab</span>
        <input id="report-reason" value={reason} maxLength={REPORT_LIMITS.reason} placeholder="Haqorat, spam, firibgarlik…" onChange={(e) => setReason(e.target.value)} />
      </label>
      <label className="safety-check"><input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} /><span>Bu kitobxonni bloklash: yozganlari menga ko‘rinmaydi</span></label>
      {error && <p className="pw-error" role="alert">{error}</p>}
      <button type="submit" className="button" disabled={busy}>{busy ? "Yuborilmoqda…" : "Yuborish"}</button>
    </form>
  );
}
