/** Viktorinaga yangi jamoaviy xona ochish (vaqtsiz, yangi kirish kodi bilan). Admin/moderator. */
import { defineRoute } from "@/server/http/handler";
import { addQuizSession, requireQuizManager } from "@/server/services/quizzes";
import type { Quiz } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<undefined, Quiz>({
  status: 201,
  handler: async ({ db, identity, params }) => {
    await requireQuizManager(db, identity.userId, params.id, "Viktorina xonasini faqat admin yoki moderator ochadi.");
    return addQuizSession(db, identity.userId, params.id);
  },
});

export const OPTIONS = POST;
