/**
 * Elektron kitob matni: saqlash, o'chirish va o'quvchiga berish.
 *
 * Ruxsat bitta joyda — `canReadFull`. Hozir: `free` kitob hammaga to'liq; `preview` kitobda (do'kon)
 * hamma boshlang'ich qismini o'qiydi, to'liq matnni kitob muharriri (tekshirish uchun) o'qiydi: kutubxonada
 * Bir Ilm admin/moderatori, do'konda do'kon egasi/menejeri.
 * Premium yoki xarid qo'shilganda faqat shu funksiya kengayadi.
 */
import { eq } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { notFound } from "@/server/http/errors";
import { canEditBookKind } from "@/server/services/store-staff";
import { EBOOK_PREVIEW, ebookAccessFor, ebookSourceOf, type Book, type Ebook, type EbookAccess, type EbookSourceData, type SaveEbookInput } from "@/shared/contract";
import { ebookPreview, ebookTextLength } from "@/shared/ebook-markup";
import { getBook, getBookRow } from "./books";

const { books, bookEbooks } = schema;

async function canReadFull(db: Database, userId: string, access: EbookAccess, kind: Book["kind"], shopId: string | null = null): Promise<boolean> {
  if (access === "free") return true;
  return canEditBookKind(db, userId, kind, shopId ?? undefined);
}

export async function readEbook(db: Database, bookId: string, userId: string): Promise<Ebook> {
  const book = await getBookRow(db, bookId);
  const row = await db.query.bookEbooks.findFirst({ where: eq(bookEbooks.bookId, bookId) });
  if (!row) throw notFound("Bu kitobning elektron shakli hali qo‘yilmagan.");
  const access = ebookAccessFor(book.kind);
  const full = await canReadFull(db, userId, access, book.kind, book.shopId);
  return {
    bookId,
    title: book.title,
    author: book.author,
    access,
    full,
    body: full ? row.body : ebookPreview(row.body, EBOOK_PREVIEW),
    chars: row.chars,
    updatedAt: row.updatedAt,
    source: ebookSourceOf(row.sourceName, row.sourceUrl),
  };
}

/**
 * Matn tayyor holda keladi (`saveEbookSchema` tozalagan). Qayta yuklansa almashtiriladi; manba berilmagan bo'lsa
 * avvalgisi qoladi (yangi e-kitobda — bo'sh).
 */
export async function saveEbook(db: Database, bookId: string, userId: string, { body, sourceName, sourceUrl }: SaveEbookInput): Promise<Book> {
  await getBookRow(db, bookId);
  const source = sourceName !== undefined || sourceUrl !== undefined ? { sourceName: sourceName ?? "", sourceUrl: sourceUrl ?? "" } : {};
  const values = { body, chars: ebookTextLength(body), updatedBy: userId, updatedAt: new Date().toISOString(), ...source };
  await db
    .insert(bookEbooks)
    .values({ bookId, ...values })
    .onConflictDoUpdate({ target: bookEbooks.bookId, set: values });
  await db.update(books).set({ updatedAt: values.updatedAt }).where(eq(books.id, bookId));
  return getBook(db, bookId);
}

/** Matnni o'zgartirmasdan faqat manbani yangilaydi (yoki bo'sh yuborilsa olib tashlaydi). */
export async function setEbookSource(db: Database, bookId: string, userId: string, { sourceName, sourceUrl }: EbookSourceData): Promise<Book> {
  await getBookRow(db, bookId);
  const stamp = new Date().toISOString();
  const updated = await db
    .update(bookEbooks)
    .set({ sourceName, sourceUrl, updatedBy: userId, updatedAt: stamp })
    .where(eq(bookEbooks.bookId, bookId))
    .returning({ bookId: bookEbooks.bookId });
  if (updated.length === 0) throw notFound("Bu kitobning elektron shakli hali qo‘yilmagan.");
  await db.update(books).set({ updatedAt: stamp }).where(eq(books.id, bookId));
  return getBook(db, bookId);
}

export async function deleteEbook(db: Database, bookId: string): Promise<Book> {
  await getBookRow(db, bookId);
  await db.delete(bookEbooks).where(eq(bookEbooks.bookId, bookId));
  return getBook(db, bookId);
}
