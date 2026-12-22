/** Viktorinalar: ro'yxat (hook) va boshqaruv so'rovlari. */
"use client";

import { useCallback, useEffect, useState } from "react";
import type { Quiz, QuizInput, QuizJoin, QuizLeaderboard, QuizLeaderboardPeriod, QuizResultMode, QuizResultsHistory } from "@/shared/contract";
import { API_PREFIX } from "./config";
import { IMAGE_SIDES, shrinkImage } from "../shrink-image";

type Envelope<T> = { data?: T; error?: { message?: string; fields?: Record<string, string[]> } };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_PREFIX}${path}`, { credentials: "include", cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new Error("Internet aloqasini tekshiring.");
  }
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.data === undefined) {
    const field = body.error?.fields && Object.values(body.error.fields)[0]?.[0];
    throw new Error(field ?? body.error?.message ?? "So'rov bajarilmadi.");
  }
  return body.data;
}

export const QUIZZES_CHANGED = "bir-quizzes-changed";
export const notifyQuizzesChanged = () => window.dispatchEvent(new Event(QUIZZES_CHANGED));

export function useQuizzes(): { items: Quiz[]; loading: boolean } {
  const [state, setState] = useState<{ items: Quiz[]; loading: boolean }>({ items: [], loading: true });
  const load = useCallback(() => {
    call<{ items: Quiz[] }>("/quizzes")
      .then((d) => setState({ items: d.items, loading: false }))
      .catch(() => setState((s) => ({ ...s, loading: false })));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(QUIZZES_CHANGED, load);
    return () => window.removeEventListener(QUIZZES_CHANGED, load);
  }, [load]);
  return state;
}

/**
 * Bitta viktorina id bo'yicha: ro'yxatda bo'lmagan (ommaga ochilmagan) viktorina ham kod yoki havola orqali ochiladi.
 * Viktorinalar o'zgarganda (xona ochildi/yopildi, o'yin boshlandi) qayta yuklanadi.
 */
export function useQuiz(id: string | null): { quiz: Quiz | null; error: string | null } {
  const [state, setState] = useState<{ id: string; quiz: Quiz | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    const load = () => {
      fetchQuiz(id)
        .then((quiz) => { if (alive) setState({ id, quiz, error: null }); })
        .catch((cause: unknown) => { if (alive) setState({ id, quiz: null, error: cause instanceof Error ? cause.message : "Viktorina topilmadi." }); });
    };
    load();
    window.addEventListener(QUIZZES_CHANGED, load);
    return () => {
      alive = false;
      window.removeEventListener(QUIZZES_CHANGED, load);
    };
  }, [id]);
  if (!id || !state || state.id !== id) return { quiz: null, error: null };
  return { quiz: state.quiz, error: state.error };
}

export const createQuiz = (input: QuizInput) => call<Quiz>("/quizzes", { method: "POST", body: JSON.stringify(input) });
export const updateQuiz = (id: string, input: QuizInput) => call<Quiz>(`/quizzes/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) });
export const deleteQuiz = (id: string) => call<unknown>(`/quizzes/${encodeURIComponent(id)}`, { method: "DELETE" });

/** Admin/moderator: yangi jamoaviy xona ochadi (vaqtsiz, yangi kirish kodi). Oldingi xona yopilgan bo'lishi kerak. */
export const addQuizSession = (quizId: string) => call<Quiz>(`/quizzes/${encodeURIComponent(quizId)}/sessions`, { method: "POST" });
export const removeQuizSession = (quizId: string, sessionId: string) =>
  call<Quiz>(`/quizzes/${encodeURIComponent(quizId)}/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
/** Admin/moderator: xonani yopadi — yangi kirish darhol yopiladi, o'yin natijalari saqlanadi. */
export const endQuizSession = (quizId: string, sessionId: string) =>
  call<Quiz>(`/quizzes/${encodeURIComponent(quizId)}/sessions/${encodeURIComponent(sessionId)}/end`, { method: "POST" });
/** Boshqaruvchi: viktorinani ommaga ochadi yoki yopadi. Ochish jamoaviy o'yin tugagach mumkin. */
export const setQuizPublic = (quizId: string, isPublic: boolean) =>
  call<Quiz>(`/quizzes/${encodeURIComponent(quizId)}/publish`, { method: "POST", body: JSON.stringify({ public: isPublic }) });
/** Bitta viktorina (kod yoki havola orqali kirganda). Ommaga ochilmagan bo'lsa — faqat ochiq xonasi bor paytda. */
export const fetchQuiz = (quizId: string) => call<Quiz>(`/quizzes/${encodeURIComponent(quizId)}`);
/** Viktorina natijalari tarixi (sessiyalar va mustaqil natijalar). Kirgan foydalanuvchilar uchun. */
export const fetchQuizResults = (quizId: string) =>
  call<QuizResultsHistory>(`/quizzes/${encodeURIComponent(quizId)}/results`);
export const joinQuizByCode = (code: string) =>
  call<QuizJoin>("/quizzes/join", { method: "POST", body: JSON.stringify({ code }) });
/** Yakka rejim natijasi. Jamoaviy natija serverda jonli xona orqali saqlanadi (bu yerdan yuborilmaydi). */
export const saveQuizResult = (input: { quizId: string; correct: number; total: number; score?: number }) =>
  call<{ score: number }>("/quizzes/results", { method: "POST", body: JSON.stringify(input) });

/** Viktorina muqovasini yuklaydi; qaytgan yo'l viktorina saqlanganda yuboriladi. */
export const uploadQuizImage = async (file: File) => {
  const image = await shrinkImage(file, IMAGE_SIDES.quiz);
  return (await call<{ url: string }>("/quiz-media", { method: "POST", headers: { "Content-Type": image.type }, body: image })).url;
};

/** Reyting: har viktorinadagi birinchi natija; jamoaviy va yakka alohida. */
export const fetchQuizLeaderboard = (period: QuizLeaderboardPeriod, mode: QuizResultMode) =>
  call<QuizLeaderboard>(`/quizzes/leaderboard?period=${period}&mode=${mode}`);
