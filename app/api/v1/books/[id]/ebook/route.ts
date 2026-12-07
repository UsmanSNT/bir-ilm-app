/**
 * Elektron kitob matni.
 *   GET    — o'qish (hamma; do'kon kitobida oddiy foydalanuvchiga faqat boshlang'ich qismi)
 *   PUT    — matnni saqlash yoki almashtirish, ixtiyoriy manba bilan (kitob muharriri)
 *   PATCH  — faqat manbani (qayerdan olingani) o'zgartirish yoki olib tashlash (kitob muharriri)
 *   DELETE — olib tashlash (kitob muharriri)
 * Kitob muharriri: kutubxona kitobida Bir Ilm admin/moderatori, do'kon kitobida do'kon egasi/menejeri.
 */
import { defineRoute } from "@/server/http/handler";
import { deleteEbook, readEbook, saveEbook, setEbookSource } from "@/server/services/ebooks";
import { requireBookEditorFor } from "@/server/services/store-staff";
import { ebookSourceSchema, saveEbookSchema, type Book, type Ebook, type EbookSourceData, type SaveEbookInput } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, Ebook>({
  handler: ({ db, identity, params }) => readEbook(db, params.id, identity.userId),
});

export const PUT = defineRoute<SaveEbookInput, Book>({
  schema: saveEbookSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => {
    await requireBookEditorFor(db, identity.userId, params.id);
    return saveEbook(db, params.id, identity.userId, input);
  },
});

export const PATCH = defineRoute<EbookSourceData, Book>({
  schema: ebookSourceSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => {
    await requireBookEditorFor(db, identity.userId, params.id);
    return setEbookSource(db, params.id, identity.userId, input);
  },
});

export const DELETE = defineRoute<undefined, Book>({
  handler: async ({ db, identity, params }) => {
    await requireBookEditorFor(db, identity.userId, params.id);
    return deleteEbook(db, params.id);
  },
});

export const OPTIONS = GET;
