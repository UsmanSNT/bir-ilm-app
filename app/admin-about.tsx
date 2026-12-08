"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import { CheckCircle2, CircleAlert, Play } from "lucide-react";
import { toast } from "sonner";
import { absoluteUrl } from "@/lib/api/config";
import { notifySiteChanged, saveAbout, useAbout } from "@/lib/api/site-client";
import { ABOUT_LIMITS, resolveAboutVideo, videoThumbnail, type AboutSettings } from "@/shared/contract";
import { computeJourney, isValidAnchor } from "@/shared/journey";
import { useInnerHeader } from "./inner-header";
import { useNow } from "./talk-format";
import { uzDateTashkent } from "./uz-date";

/** Admin: «Biz haqimizda» matni, tanishtiruv videosi va hisobning tayanch nuqtasi. «Saqlash» — navbarda. */
export default function AdminAbout({ onBack }: { onBack: () => void }) {
  const { value, loading } = useAbout();
  if (loading) return <p className="admin-empty">Yuklanmoqda…</p>;
  return <AboutForm initial={value} onBack={onBack} />;
}

function AboutForm({ initial, onBack }: { initial: AboutSettings; onBack: () => void }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const minute = Math.floor(useNow(60_000) / 60_000) * 60_000;

  const preview = useMemo(() => (isValidAnchor(form.anchor) ? computeJourney(form.anchor, minute) : null), [form.anchor, minute]);
  const video = useMemo(() => resolveAboutVideo(form.videoUrl), [form.videoUrl]);
  const poster = video ? (video.kind === "file" ? video.poster : videoThumbnail(video)) : null;
  const custom = form.videoUrl.trim() !== "";
  const set = <K extends keyof AboutSettings>(key: K, next: AboutSettings[K]) => setForm((current) => ({ ...current, [key]: next }));

  useInnerHeader({
    title: "Biz haqimizda",
    onBack,
    action: { label: busy ? "Saqlanmoqda…" : "Saqlash", tone: "primary", disabled: busy || !video || !preview, onClick: () => formRef.current?.requestSubmit() },
  }, 2);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !video || !preview) return;
    setBusy(true);
    setError("");
    try {
      setForm(await saveAbout(form));
      notifySiteChanged();
      toast.success("Saqlandi");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} className="abs-form" onSubmit={(e) => void submit(e)}>
      <section className="abs-card abs-video">
        <span className="abs-video-thumb" aria-hidden="true">
          {poster && <img src={absoluteUrl(poster)} alt="" loading="lazy" />}
          <span><Play size={16} /></span>
        </span>
        <div className="abs-video-field">
          <label className="abs-label" htmlFor="abs-video-url">Video havolasi</label>
          <input
            id="abs-video-url"
            className="abs-input"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={ABOUT_LIMITS.videoUrl}
            placeholder="YouTube, Instagram yoki .mp4"
            value={form.videoUrl}
            aria-invalid={!video}
            aria-describedby="abs-video-state"
            onChange={(e) => set("videoUrl", e.target.value)}
          />
          <span id="abs-video-state" className={`abs-chip${video ? " is-ok" : " is-bad"}`}>
            {video ? <CheckCircle2 size={14} aria-hidden="true" /> : <CircleAlert size={14} aria-hidden="true" />}
            {!video ? "Havola tanilmadi" : custom ? "Video tanildi" : "Standart video · 0:34"}
          </span>
        </div>
      </section>

      <section className="abs-card">
        <div className="abs-label-row">
          <label className="abs-label" htmlFor="abs-intro">Matn</label>
          <span>{form.intro.length} / {ABOUT_LIMITS.intro}</span>
        </div>
        <textarea id="abs-intro" className="abs-input" rows={7} required maxLength={ABOUT_LIMITS.intro} value={form.intro} onChange={(e) => set("intro", e.target.value)} />
      </section>

      <fieldset className="abs-card abs-anchor">
        <legend>Hisob nuqtasi</legend>
        <div className="abs-two">
          <div>
            <label className="abs-label" htmlFor="abs-anchor-n">Kitob raqami</label>
            <input id="abs-anchor-n" className="abs-input" type="number" inputMode="numeric" min={1} max={ABOUT_LIMITS.anchorMax} required value={form.anchor.number || ""} onChange={(e) => set("anchor", { ...form.anchor, number: Number(e.target.value) })} />
          </div>
          <div>
            <label className="abs-label" htmlFor="abs-anchor-date">Sana (shanba)</label>
            <input id="abs-anchor-date" className="abs-input" type="date" required value={form.anchor.date} onChange={(e) => set("anchor", { ...form.anchor, date: e.target.value })} />
          </div>
        </div>
        <p className={`abs-note${preview ? "" : " is-bad"}`} aria-live="polite">
          {preview
            ? `${uzDateTashkent(preview.start)} dan · ${preview.completed} kitob · keyingisi ${preview.next.n}-kitob, ${uzDateTashkent(preview.next.at, false)}`
            : "Sana shanba, raqam musbat butun son bo‘lsin."}
        </p>
      </fieldset>

      {error && <p className="admin-error" role="alert">{error}</p>}
    </form>
  );
}
