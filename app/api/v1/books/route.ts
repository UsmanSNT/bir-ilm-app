/**
 * Kitoblar katalogi.
 *
 * Katalog bazadan keladi, shuning uchun uni o'zgartirish uchun Android/iOS
 * ilovasini qayta chiqarish shart emas. Kutubxona kitobini Bir Ilm admin/moderatori, do'kon kitobini
 * do'kon egasi/menejeri qo'shadi (rollar bir-biridan mustaqil).
 */
import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/server/db/client";
import { defineRoute } from "@/server/http/handler";
import { createBook, listCatalog } from "@/server/services/books";
import { weekBookOnAir } from "@/server/services/journey";
import { listBooks } from "@/server/services/library";
import { requireBookEditor, shopFrom } from "@/server/services/store-staff";
import { createBookSchema, type Book, type CreateBookInput } from "@/shared/contract";

export const runtime = "edge";

type BooksResponse = {
  items: Book[];
  /** Shu haftaning kitobi. Shanba 24:00 (Seul) o'tgach — null (suhbat holatiga bog'liq emas). */
  activeBookId: string | null;
};

const querySchema = z.object({ kind: z.enum(["library", "store"]).default("library") });
type Query = z.infer<typeof querySchema>;

/**
 * `?kind=store&shop=<id>` — shu do'kon mahsulotlari (narxsizlari ham): faqat o'sha do'kon egasi/menejeri.
 * Odatda — kutubxona kitoblari. POST: do'kon mahsuloti `?shop=` dagi do'konga qo'shiladi.
 */
export const GET = defineRoute<Query, BooksResponse>({
  schema: querySchema,
  source: "query",
  handler: async ({ request, db, identity, input }) => {
    if (input.kind === "store") {
      const shopId = shopFrom(request);
      await requireBookEditor(db, identity.userId, "store", "ko‘radi", shopId);
      return { items: await listCatalog(db, "store", shopId), activeBookId: null };
    }
    const items = await listBooks(db);
    const active = items.find((book) => book.active) ?? null;
    if (!active || (await weekBookOnAir(db, active.id))) return { items, activeBookId: active?.id ?? null };
    // Hafta tugadi (shanba 24:00 Seul): e'lon bazada ham tushadi, admin yangi hafta kitobini joylaguncha bo'sh turadi.
    await db.update(schema.books).set({ active: false }).where(eq(schema.books.id, active.id));
    return { items: items.map((book) => (book.id === active.id ? { ...book, active: false } : book)), activeBookId: null };
  },
});

export const POST = defineRoute<CreateBookInput, Book>({
  schema: createBookSchema,
  source: "body",
  status: 201,
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireBookEditor(db, identity.userId, input.kind, "qo‘shadi", shopId);
    return createBook(db, identity.userId, input, shopId);
  },
});

export const OPTIONS = GET;
