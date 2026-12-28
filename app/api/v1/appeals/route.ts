/** Foydalanuvchining murojaat va shikoyatlari: ro'yxat (javoblari bilan) va yangisini yuborish. */
import { defineRoute } from "@/server/http/handler";
import { createAppeal, listMyAppeals } from "@/server/services/appeals";
import { createAppealSchema, type Appeal, type CreateAppealInput } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: Appeal[] }>({
  handler: async ({ db, identity }) => ({ items: await listMyAppeals(db, identity.userId) }),
});

export const POST = defineRoute<CreateAppealInput, { items: Appeal[] }>({
  schema: createAppealSchema,
  source: "body",
  status: 201,
  handler: async ({ db, identity, input }) => ({ items: await createAppeal(db, identity.userId, input) }),
});

export const OPTIONS = GET;
