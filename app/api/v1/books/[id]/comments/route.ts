/**
 * Kitob izohlari: sahifalangan ro'yxat va yozish.
 *
 * Muallif identifikatori mijozdan emas, serverdagi sessiyadan olinadi; ism ham serverdagi profildan.
 * Tahrirlash va o'chirish: `[commentId]` marshrutida.
 */
import { defineRoute } from "@/server/http/handler";
import { bookIdFrom } from "@/server/http/comment-params";
import { createBookComment, listBookComments } from "@/server/services/book-comments";
import {
  createCommentSchema,
  listCommentsQuerySchema,
  type BookComment,
  type BookCommentPage,
  type CreateCommentInput,
  type ListCommentsQuery,
} from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<ListCommentsQuery, BookCommentPage>({
  schema: listCommentsQuerySchema,
  source: "query",
  handler: ({ db, identity, input, params }) => listBookComments(db, identity.userId, bookIdFrom(params), input),
});

export const POST = defineRoute<CreateCommentInput, BookComment>({
  schema: createCommentSchema,
  source: "body",
  status: 201,
  handler: ({ db, identity, input, params }) => createBookComment(db, identity.userId, bookIdFrom(params), input.body),
});

export const OPTIONS = GET;
