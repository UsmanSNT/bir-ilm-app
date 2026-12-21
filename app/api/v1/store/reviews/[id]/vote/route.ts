/** Sharhga «Foydali» ovozi: `{ helpful: true }` — qo'yish, `false` — olib tashlash. Kitobning yangilangan sharhlari qaytadi. */
import { defineRoute } from "@/server/http/handler";
import { badRequest } from "@/server/http/errors";
import { voteReview } from "@/server/services/store";
import { reviewVoteSchema, type ReviewSummary, type ReviewVoteInput } from "@/shared/contract";

export const runtime = "edge";

export const PUT = defineRoute<ReviewVoteInput, ReviewSummary>({
  schema: reviewVoteSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => {
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest("Sharh raqami noto‘g‘ri.");
    return voteReview(db, identity.userId, id, input.helpful);
  },
});

export const OPTIONS = PUT;
