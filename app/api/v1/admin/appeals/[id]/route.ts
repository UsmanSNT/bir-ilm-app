/** Admin: murojaatga javob berish, yopish yoki qayta ochish. */
import { defineRoute } from "@/server/http/handler";
import { handleAppeal } from "@/server/services/appeals";
import { requireRole } from "@/server/services/roles";
import { handleAppealSchema, type HandleAppealInput } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<HandleAppealInput, { ok: true }>({
  schema: handleAppealSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => {
    await requireRole(db, identity.userId, ["admin"]);
    await handleAppeal(db, identity.userId, Number(params.id), input);
    return { ok: true };
  },
});

export const OPTIONS = PATCH;
