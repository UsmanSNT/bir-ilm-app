/** Kitobni tahrirlash, "haftaning kitobi" qilish va o'chirish. Kutubxona — Bir Ilm admin/moderatori, do'kon — do'kon egasi/menejeri. */
import { defineRoute } from "@/server/http/handler";
import { deleteBook, updateBook } from "@/server/services/books";
import { requireBookEditorFor } from "@/server/services/store-staff";
import { updateBookSchema, type Book, type Empty, type UpdateBookInput } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<UpdateBookInput, Book>({
  schema: updateBookSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => {
    await requireBookEditorFor(db, identity.userId, params.id);
    return updateBook(db, params.id, input);
  },
});

export const DELETE = defineRoute<undefined, Empty>({
  handler: async ({ db, identity, params }) => {
    await requireBookEditorFor(db, identity.userId, params.id, "o‘chiradi");
    await deleteBook(db, params.id);
    return {} as Empty;
  },
});

export const OPTIONS = PATCH;
