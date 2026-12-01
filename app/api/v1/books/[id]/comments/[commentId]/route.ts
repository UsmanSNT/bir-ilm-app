/**
 * Bitta izoh: tahrirlash (faqat muallif) va o'chirish (muallif yoki moderator/admin).
 */
import { defineRoute } from "@/server/http/handler";
import { bookIdFrom, commentIdFrom } from "@/server/http/comment-params";
import { deleteBookComment, updateBookComment } from "@/server/services/book-comments";
import { updateCommentSchema, type BookComment, type UpdateCommentInput } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<UpdateCommentInput, BookComment>({
  schema: updateCommentSchema,
  source: "body",
  handler: ({ db, identity, input, params }) =>
    updateBookComment(db, identity.userId, bookIdFrom(params), commentIdFrom(params), input.body),
});

export const DELETE = defineRoute<undefined, { id: number }>({
  handler: ({ db, identity, params }) =>
    deleteBookComment(db, identity.userId, bookIdFrom(params), commentIdFrom(params)),
});

export const OPTIONS = PATCH;
