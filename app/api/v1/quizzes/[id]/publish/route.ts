/** Viktorinani ommaga ochish yoki yopish (faqat boshqaruvchi). Jamoaviy-birinchi viktorina jamoaviy o'yin tugagach ochiladi. */
import { defineRoute } from "@/server/http/handler";
import { requireQuizManager, setQuizPublic } from "@/server/services/quizzes";
import { quizPublishSchema, type Quiz, type QuizPublishInput } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<QuizPublishInput, Quiz>({
  schema: quizPublishSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => {
    await requireQuizManager(db, identity.userId, params.id, "Viktorinani faqat admin yoki moderator ommaga ochadi.");
    return setQuizPublic(db, params.id, input.public);
  },
});

export const OPTIONS = POST;
