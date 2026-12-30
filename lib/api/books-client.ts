/** Kitoblar katalogi: yuklash, tahrirlash va media fayllarni bo'laklab yuklash. */
"use client";

import { useBlocksVersion } from "./safety-client";
import { useCallback, useEffect, useState } from "react";
import type { z } from "zod";
import { forShop } from "./admin-shop";
import { BOOK_LIMITS, createBookSchema, type Book, type BookComment, type BookCommentPage, type CreateEbookMarkInput, type Ebook, type EbookMark, type EbookSourceInput, type UpdateBookInput } from "@/shared/contract";
import { API_PREFIX, absoluteUrl } from "./config";
import { shareRequest } from "./share-request";
import { IMAGE_SIDES, shrinkImage } from "../shrink-image";

type Envelope<T> = { ok?: boolean; data?: T; error?: { message?: string; received?: number } };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_PREFIX}${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.data === undefined) throw new Error(body.error?.message ?? "So'rov bajarilmadi.");
  return body.data;
}

const CHANGED = "bir-catalog-changed";
const catalogRequest = shareRequest(() => call<{ items: Book[]; activeBookId: string | null }>("/books"));
export const notifyCatalogChanged = () => {
  catalogRequest.reset();
  window.dispatchEvent(new Event(CHANGED));
};

export type Catalog = { items: Book[]; active: Book | null; loading: boolean; error: string };

/** Do'kon mahsulotlari (admin/moderator): kutubxona kitoblaridan alohida ro'yxat. */
export function useStoreCatalog(): { items: Book[]; loading: boolean; error: string; reload: () => void } {
  const [state, setState] = useState<{ items: Book[]; loading: boolean; error: string }>({ items: [], loading: true, error: "" });
  const reload = useCallback(() => {
    call<{ items: Book[] }>(forShop("/books?kind=store"))
      .then((data) => setState({ items: data.items.map((b) => ({ ...b, coverUrl: absoluteUrl(b.coverUrl) })), loading: false, error: "" }))
      .catch((e: Error) => setState((s) => ({ ...s, loading: false, error: e.message })));
  }, []);
  useEffect(() => {
    reload();
    window.addEventListener(CHANGED, reload);
    return () => window.removeEventListener(CHANGED, reload);
  }, [reload]);
  return { ...state, reload };
}

/** Katalog: bir joyda o'zgarsa (kitob qo'shildi/tahrirlandi), hamma joyda yangilanadi. */
export function useCatalog(): Catalog & { reload: () => void } {
  const [state, setState] = useState<Catalog>({ items: [], active: null, loading: true, error: "" });
  const reload = useCallback(() => {
    catalogRequest.load()
      .then((data) => {
        // Ilovada sahifa https://localhost dan ochiladi — media manzillari serverga ko'rsatilsin.
        const items = data.items.map((b) => ({
          ...b,
          coverUrl: absoluteUrl(b.coverUrl),
          audioUrl: absoluteUrl(b.audioUrl),
          tracks: b.tracks.map((t) => ({ ...t, url: absoluteUrl(t.url) })),
        }));
        setState({ items, active: items.find((b) => b.id === data.activeBookId) ?? null, loading: false, error: "" });
      })
      .catch((e: Error) => setState((s) => ({ ...s, loading: false, error: e.message })));
  }, []);
  useEffect(() => {
    reload();
    window.addEventListener(CHANGED, reload);
    return () => window.removeEventListener(CHANGED, reload);
  }, [reload]);
  return { ...state, reload };
}

/** Do'kon mahsuloti xodim boshqarayotgan do'konga qo'shiladi (`?shop=`). */
export const createBook = (input: z.input<typeof createBookSchema>) =>
  call<Book>(input.kind === "store" ? forShop("/books") : "/books", { method: "POST", body: JSON.stringify(input) });
export const updateBook = (id: string, input: UpdateBookInput) =>
  call<Book>(`/books/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });
export const deleteBook = (id: string) => call(`/books/${encodeURIComponent(id)}`, { method: "DELETE" });

/** Elektron kitob matni (do'kon kitobida oddiy foydalanuvchiga boshlang'ich qismi). */
/** Kitob izohlari sahifasi: `before` berilsa undan eskirog'i. */
export const fetchBookComments = (bookId: string, options: { before?: number; limit?: number } = {}) => {
  const params = new URLSearchParams();
  if (options.before !== undefined) params.set("before", String(options.before));
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  const query = params.toString();
  return call<BookCommentPage>(`/books/${encodeURIComponent(bookId)}/comments${query ? `?${query}` : ""}`);
};
export const postBookComment = (bookId: string, body: string) =>
  call<BookComment>(`/books/${encodeURIComponent(bookId)}/comments`, { method: "POST", body: JSON.stringify({ body }) });
export const editBookComment = (bookId: string, commentId: number, body: string) =>
  call<BookComment>(`/books/${encodeURIComponent(bookId)}/comments/${commentId}`, { method: "PATCH", body: JSON.stringify({ body }) });
export const removeBookComment = (bookId: string, commentId: number) =>
  call<{ id: number }>(`/books/${encodeURIComponent(bookId)}/comments/${commentId}`, { method: "DELETE" });

export type BookCommentsView = {
  items: BookComment[];
  total: number;
  /** Eskiroq izohlar bormi (keyingi sahifa `before` qiymati); null — yo'q. */
  nextBefore: number | null;
  loading: boolean;
  loadingOlder: boolean;
  error: string;
};

type CommentsState = { bookId: string; items: BookComment[]; total: number; nextBefore: number | null; loadingOlder: boolean; error: string };

/**
 * Bitta kitobning izohlari. Kitob almashsa, eski kitobning javobi yangi ro'yxatga tushmaydi:
 * holat `bookId` bilan saqlanadi va faqat joriy kitob uchun o'qiladi.
 */
export function useBookComments(bookId: string) {
  const [state, setState] = useState<CommentsState | null>(null);
  const blocks = useBlocksVersion();

  useEffect(() => {
    let alive = true;
    fetchBookComments(bookId).then(
      (page) => alive && setState({ bookId, items: page.items, total: page.total, nextBefore: page.nextBefore, loadingOlder: false, error: "" }),
      (e: Error) => alive && setState({ bookId, items: [], total: 0, nextBefore: null, loadingOlder: false, error: e.message }),
    );
    return () => {
      alive = false;
    };
  }, [bookId, blocks]);

  const current = state?.bookId === bookId ? state : null;
  const view: BookCommentsView = {
    items: current?.items ?? [],
    total: current?.total ?? 0,
    nextBefore: current?.nextBefore ?? null,
    loading: current === null,
    loadingOlder: current?.loadingOlder ?? false,
    error: current?.error ?? "",
  };

  /** Yangi izoh: ro'yxat oxiriga qo'shiladi. */
  const add = useCallback(
    async (body: string): Promise<BookComment> => {
      const created = await postBookComment(bookId, body);
      setState((prev) => (prev?.bookId === bookId ? { ...prev, items: [...prev.items, created], total: prev.total + 1 } : prev));
      return created;
    },
    [bookId],
  );

  /** Tahrir: izoh joyida yangilanadi. */
  const edit = useCallback(
    async (commentId: number, body: string): Promise<BookComment> => {
      const updated = await editBookComment(bookId, commentId, body);
      setState((prev) =>
        prev?.bookId === bookId ? { ...prev, items: prev.items.map((item) => (item.id === commentId ? updated : item)) } : prev,
      );
      return updated;
    },
    [bookId],
  );

  /** O'chirish: izoh ro'yxatdan olinadi. */
  const remove = useCallback(
    async (commentId: number): Promise<void> => {
      await removeBookComment(bookId, commentId);
      setState((prev) =>
        prev?.bookId === bookId ? { ...prev, items: prev.items.filter((item) => item.id !== commentId), total: Math.max(0, prev.total - 1) } : prev,
      );
    },
    [bookId],
  );

  /** Eskiroq sahifani oldiga qo'shadi (takrorlanmasdan). */
  const loadOlder = useCallback(async (): Promise<void> => {
    const before = state?.bookId === bookId ? state.nextBefore : null;
    if (before === null) return;
    setState((prev) => (prev?.bookId === bookId ? { ...prev, loadingOlder: true, error: "" } : prev));
    try {
      const page = await fetchBookComments(bookId, { before });
      setState((prev) => {
        if (prev?.bookId !== bookId) return prev;
        const known = new Set(prev.items.map((item) => item.id));
        const older = page.items.filter((item) => !known.has(item.id));
        return { ...prev, items: [...older, ...prev.items], total: page.total, nextBefore: page.nextBefore, loadingOlder: false };
      });
    } catch (e) {
      setState((prev) => (prev?.bookId === bookId ? { ...prev, loadingOlder: false, error: e instanceof Error ? e.message : "Izohlar yuklanmadi." } : prev));
      throw e;
    }
  }, [bookId, state]);

  return { ...view, add, edit, remove, loadOlder };
}

export const fetchEbook = (id: string, signal?: AbortSignal) => call<Ebook>(`/books/${encodeURIComponent(id)}/ebook`, { signal });
/** `source` berilmasa mavjud manba o'zgarmaydi. */
export const saveEbook = (id: string, body: string, source?: EbookSourceInput) =>
  call<Book>(`/books/${encodeURIComponent(id)}/ebook`, { method: "PUT", body: JSON.stringify({ body, ...source }) });
/** Matnni tegmasdan manbani almashtirish; ikkalasi bo'sh — olib tashlash. */
export const saveEbookSource = (id: string, source: EbookSourceInput) =>
  call<Book>(`/books/${encodeURIComponent(id)}/ebook`, { method: "PATCH", body: JSON.stringify(source) });
export const deleteEbook = (id: string) => call<Book>(`/books/${encodeURIComponent(id)}/ebook`, { method: "DELETE" });

/** Audio davomiyligini brauzerning o'zi o'qiydi (serverda dekoder kerak bo'lmaydi). */
export function audioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const probe = new Audio();
    const done = (seconds: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(seconds) ? Math.round(seconds) : 0);
    };
    probe.preload = "metadata";
    probe.onloadedmetadata = () => done(probe.duration);
    probe.onerror = () => done(0);
    probe.src = url;
  });
}

/**
 * Faylni 8 MB bo'laklarda yuklaydi. Ulanish uzilsa, serverdan qancha kelganini
 * so'rab, o'sha joydan davom etadi (bir necha marta qayta urinadi).
 * Kitob qismlari va suhbat audiosi uchun umumiy; oxirgi bo'lakdagi javobni qaytaradi.
 */
export async function uploadChunked<T>(
  url: string,
  file: File,
  onProgress: (sent: number, total: number) => void,
  options: { signal?: AbortSignal; headers?: Record<string, string> } = {},
): Promise<T> {
  const { signal } = options;
  const type = file.type || "audio/mpeg";
  const seconds = type.startsWith("audio/") ? await audioDuration(file) : 0;
  const received = (body: { error?: { received?: number; fields?: { received?: string[] } } } | null) =>
    body?.error?.received ?? (body?.error?.fields?.received ? Number(body.error.fields.received[0]) : undefined);

  // Oldingi uzilgan yuklash o'sha fayl uchun bo'lsa — davom ettiramiz.
  let offset = 0;
  const status = await fetch(url, { credentials: "include", signal }).then((r) => r.json()).catch(() => null) as Envelope<{ received: number; total: number; type: string }> | null;
  if (status?.data && status.data.total === file.size && status.data.type === type) offset = status.data.received;

  let failures = 0;
  while (true) {
    const end = Math.min(file.size, offset + BOOK_LIMITS.chunkBytes);
    onProgress(offset, file.size);
    try {
      const res = await fetch(url, {
        method: "PUT",
        credentials: "include",
        signal,
        body: file.slice(offset, end),
        headers: {
          "Content-Type": "application/octet-stream",
          "X-Upload-Offset": String(offset),
          "X-Upload-Total": String(file.size),
          "X-Upload-Type": type,
          ...(end === file.size && seconds ? { "X-Audio-Seconds": String(seconds) } : {}),
          ...options.headers,
        },
      });
      const body = (await res.json().catch(() => ({}))) as Envelope<T & { done: boolean; received: number }> & { error?: { fields?: { received?: string[] } } };
      const resume = received(body);
      if (res.status === 409 && typeof resume === "number") {
        offset = resume;
        continue;
      }
      if (!res.ok || !body.data) throw Object.assign(new Error(body.error?.message ?? "Yuklab bo'lmadi."), { fatal: res.status >= 400 && res.status < 500 });
      failures = 0;
      offset = body.data.received;
      if (body.data.done) {
        onProgress(file.size, file.size);
        return body.data;
      }
    } catch (error) {
      if (signal?.aborted || (error as { fatal?: boolean }).fatal || ++failures > 5) throw error;
      // Tarmoq uzildi — biroz kutib, server qayerda to'xtaganini so'raymiz.
      await new Promise((r) => setTimeout(r, 1500 * failures));
      const again = await fetch(url, { credentials: "include", signal }).then((r) => r.json()).catch(() => null) as Envelope<{ received: number }> | null;
      if (again?.data) offset = again.data.received;
    }
  }
}

/** Muqova (avval kichraytiriladi) yoki yangi audio qism. Audio har safar oxiriga yangi qism bo'lib qo'shiladi. */
export async function uploadBookMedia(
  bookId: string,
  kind: "cover" | "audio",
  file: File,
  onProgress: (sent: number, total: number) => void,
  signal?: AbortSignal,
  trackTitle = "",
): Promise<Book> {
  const url = `${API_PREFIX}/books/${encodeURIComponent(bookId)}/media?kind=${kind}`;
  const upload = kind === "cover" ? await shrinkImage(file, IMAGE_SIDES.bookCover) : file;
  if (kind === "cover" && upload.size > BOOK_LIMITS.coverBytes) throw new Error("Muqova 5 MB dan oshmasin.");
  const data = await uploadChunked<{ book: Book }>(url, upload, onProgress, {
    signal,
    headers: trackTitle ? { "X-Track-Title": encodeURIComponent(trackTitle) } : {},
  });
  return data.book;
}

/** Qismlar tartibi va nomlari. */
export const saveTracks = (bookId: string, tracks: Array<{ id: string; title: string }>) =>
  call<Book>(`/books/${encodeURIComponent(bookId)}/tracks`, { method: "PUT", body: JSON.stringify({ tracks }) });

export const deleteTrack = (bookId: string, trackId: string) =>
  call<Book>(`/books/${encodeURIComponent(bookId)}/tracks/${encodeURIComponent(trackId)}`, { method: "DELETE" });

/** Foydalanuvchining xatcho‘plari va belgilari (shu kitob uchun). */
export const fetchMarks = (id: string) => call<{ items: EbookMark[] }>(`/books/${encodeURIComponent(id)}/marks`).then((d) => d.items);
export const addMark = (id: string, input: CreateEbookMarkInput) =>
  call<EbookMark>(`/books/${encodeURIComponent(id)}/marks`, { method: "POST", body: JSON.stringify(input) });
export const removeMark = (id: string, markId: string) =>
  call(`/books/${encodeURIComponent(id)}/marks/${encodeURIComponent(markId)}`, { method: "DELETE" });
