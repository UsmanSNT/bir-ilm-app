/** Ijtimoiy tarmoq havolalari va qisqa videolar uchun REST yordamchilari va hook'lar. */
"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_ABOUT } from "@/shared/contract/about";
import { EMPTY_DONATION, type DonationInput, type DonationSettings } from "@/shared/contract";
import type { AboutSettings, JourneyBook, JourneyDetailsInput, JourneyImportInput, JourneyImportResult, JourneySlot, JourneyTitleInput, SiteLinks, SiteLinksInput, SiteVideo, TeamMember, TeamMemberInput, Wisdom, WisdomInput, WisdomToday, WisdomUpdate } from "@/shared/contract";
import { API_PREFIX } from "./config";

type Envelope<T> = { data?: T; error?: { message?: string; fields?: Record<string, string[]> } };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_PREFIX}${path}`, { credentials: "include", cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.data === undefined) {
    // Validatsiya xatosida aniq maydon xabari umumiy xabardan foydaliroq.
    const field = body.error?.fields && Object.values(body.error.fields)[0]?.[0];
    throw new Error(field ?? body.error?.message ?? "So'rov bajarilmadi.");
  }
  return body.data;
}

export const SITE_CHANGED = "bir-site-changed";
export const notifySiteChanged = () => window.dispatchEvent(new Event(SITE_CHANGED));

const SITE_EVENTS = [SITE_CHANGED] as const;

/** Bir martalik yuklash; admin o'zgartirsa hamma joyda yangilanadi. `events` barqaror (modul darajasidagi) ro'yxat bo'lsin. */
function useRemote<T>(load: () => Promise<T>, initial: T, events: readonly string[] = SITE_EVENTS): { value: T; loading: boolean } {
  const [state, setState] = useState({ value: initial, loading: true });
  const run = useCallback(() => { load().then((value) => setState({ value, loading: false })).catch(() => setState((s) => ({ ...s, loading: false }))); }, [load]);
  useEffect(() => {
    run();
    for (const name of events) window.addEventListener(name, run);
    return () => { for (const name of events) window.removeEventListener(name, run); };
  }, [run, events]);
  return state;
}

const loadLinks = () => call<SiteLinks>("/site/links");
const loadVideos = () => call<{ items: SiteVideo[] }>("/site/videos").then((d) => d.items);
const NO_LINKS: SiteLinks = {};
const NO_VIDEOS: SiteVideo[] = [];

const loadWisdom = () => call<WisdomToday>("/site/wisdom");
const NO_WISDOM: WisdomToday = { today: null, items: null };

export const useSiteLinks = () => useRemote(loadLinks, NO_LINKS);
/** Bugungi hikmat (admin uchun to'liq ro'yxat ham). Admin o'zgartirsa hamma joyda yangilanadi. */
export const useWisdom = () => useRemote(loadWisdom, NO_WISDOM);
export const useSiteVideos = () => useRemote(loadVideos, NO_VIDEOS);

export const saveSiteLinks = (input: SiteLinksInput) => call<SiteLinks>("/site/links", { method: "PUT", body: JSON.stringify(input) });
export const addSiteVideo = (url: string, title: string) => call<SiteVideo>("/site/videos", { method: "POST", body: JSON.stringify({ url, title }) });
export const removeSiteVideo = (id: string) => call<unknown>(`/site/videos/${encodeURIComponent(id)}`, { method: "DELETE" });

export const createWisdom = (input: WisdomInput) => call<Wisdom>("/site/wisdom", { method: "POST", body: JSON.stringify(input) });
export const updateWisdom = (id: string, input: WisdomUpdate) => call<Wisdom>(`/site/wisdom/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) });
export const deleteWisdom = (id: string) => call<unknown>(`/site/wisdom/${encodeURIComponent(id)}`, { method: "DELETE" });

// ── Loyiha jamoasi va «Biz haqimizda» ───────────────────────────────

type TeamList = { items: TeamMember[] };
const items = <T,>(d: { items: T[] }) => d.items;
const memberPath = (id: string) => `/site/team/${encodeURIComponent(id)}`;

const loadTeam = () => call<TeamList>("/site/team").then(items);
const loadTeamAll = () => call<TeamList>("/site/team?all=1").then(items);
const NO_TEAM: TeamMember[] = [];
const loadAbout = () => call<AboutSettings>("/site/about");

/** Saytdagi jamoa. `includeHidden` — admin uchun yashirinlari bilan (server ham faqat adminga beradi). */
export const useTeam = (includeHidden = false) => useRemote(includeHidden ? loadTeamAll : loadTeam, NO_TEAM);
/** Yuklanguncha standart qiymat: hisoblar darhol chiqadi, keyin kerak bo'lsa yangilanadi. */
export const useAbout = () => useRemote(loadAbout, DEFAULT_ABOUT);

/** Suhbat vaqti belgilanganda ro'yxatga yoziladi: app/talk-format.ts dagi TALKS_CHANGED hodisasi bilan bir xil nom. */
// Kitob saqlanganda ham («Suhbat raqami» o'zgargan bo'lishi mumkin): books-client dagi hodisa nomi bilan bir xil.
const JOURNEY_EVENTS = [SITE_CHANGED, "bir-talks-changed", "bir-catalog-changed"] as const;
const loadJourneyBooks = () => call<{ items: JourneyBook[] }>("/site/journey").then(items);
const NO_JOURNEY_BOOKS: JourneyBook[] = [];
/** «Bir Ilm yo'li»: suhbat vaqti belgilangan hafta kitoblari (tartib raqami bilan). Suhbat o'zgarganda yangilanadi. */
export const useJourneyBooks = () => useRemote(loadJourneyBooks, NO_JOURNEY_BOOKS, JOURNEY_EVENTS);

/** Admin: bitta haftaning kitob nomini yozish/olib tashlash va ro'yxatni bir yo'la joylash. Javob — yangilangan to'liq ro'yxat. */
export const saveJourneyTitle = (number: number, input: JourneyTitleInput) =>
  call<{ items: JourneyBook[] }>(`/site/journey/${number}`, { method: "PUT", body: JSON.stringify(input) }).then(items);
const loadJourneySlots = () => call<{ items: JourneySlot[] }>("/site/journey/slots").then(items);
const NO_JOURNEY_SLOTS: JourneySlot[] = [];
/** «Bir Ilm yo'li» javoni: har bir hafta yacheykasi (bo'sh ham). Suhbat yoki kitob o'zgarganda yangilanadi. */
export const useJourneySlots = () => useRemote(loadJourneySlots, NO_JOURNEY_SLOTS, JOURNEY_EVENTS);

/** Admin yoki moderator: yacheykani (nom, muallif, matn, moderator) saqlaydi. Javob — yangilangan yacheyka. */
export const saveJourneySlot = (number: number, input: JourneyDetailsInput) =>
  call<{ item: JourneySlot }>(`/site/journey/slots/${number}`, { method: "PUT", body: JSON.stringify(input) }).then((d) => d.item);
export const removeJourneyTitle = (number: number) => call<{ items: JourneyBook[] }>(`/site/journey/${number}`, { method: "DELETE" }).then(items);
export const importJourneyTitles = (rows: JourneyImportInput["items"]) =>
  call<JourneyImportResult>("/site/journey/import", { method: "POST", body: JSON.stringify({ items: rows }) });

export const fetchTeamAdmin = loadTeamAll;
export const createTeamMember = (input: TeamMemberInput) => call<TeamList>("/site/team", { method: "POST", body: JSON.stringify(input) }).then(items);
export const updateTeamMember = (id: string, input: TeamMemberInput) => call<TeamList>(memberPath(id), { method: "PUT", body: JSON.stringify(input) }).then(items);
export const deleteTeamMember = (id: string) => call<TeamList>(memberPath(id), { method: "DELETE" }).then(items);
export const moveTeamMember = (id: string, direction: "up" | "down") => call<TeamList>(`${memberPath(id)}/move`, { method: "POST", body: JSON.stringify({ direction }) }).then(items);
export const uploadTeamPhoto = (id: string, file: Blob) => call<TeamList>(`${memberPath(id)}/photo`, { method: "POST", headers: { "Content-Type": file.type }, body: file }).then(items);
export const removeTeamPhoto = (id: string) => call<TeamList>(`${memberPath(id)}/photo`, { method: "DELETE" }).then(items);

export const saveAbout = (input: AboutSettings) => call<AboutSettings>("/site/about", { method: "PUT", body: JSON.stringify(input) });

// ── Donat ─────────────────────────────────────────────────────────
const loadDonation = () => call<DonationSettings>("/site/donation");
/** Donat rekvizitlari (admin kiritadi). Yuklanmaguncha bo'sh — tugma ko'rinmaydi. */
export const useDonation = () => useRemote(loadDonation, EMPTY_DONATION);
export const saveDonation = (input: DonationInput) => call<DonationSettings>("/site/donation", { method: "PUT", body: JSON.stringify(input) });
