/** Admin: foydalanuvchini bloklash, o'chirish yoki qayta faollashtirish. */
import { defineRoute } from "@/server/http/handler";
import { setUserStatus } from "@/server/services/roles";
import { setUserStatusSchema, type AdminUser, type SetUserStatusInput } from "@/shared/contract";

export const runtime = "edge";

export const PATCH = defineRoute<SetUserStatusInput, AdminUser>({
  schema: setUserStatusSchema,
  source: "body",
  handler: ({ db, identity, input, params }) => setUserStatus(db, identity.userId, params.id, input),
});

export const OPTIONS = PATCH;
