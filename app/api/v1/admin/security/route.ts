/** Admin: xavfsizlik hodisalari ro'yxati va «ko'rib chiqildi» belgisi. */
import { defineRoute } from "@/server/http/handler";
import { requireRole } from "@/server/services/roles";
import { resolveSecurityEvents, securityOverview } from "@/server/services/security";
import { resolveSecuritySchema, type ResolveSecurityInput, type SecurityOverview } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, SecurityOverview>({
  handler: async ({ db, identity }) => {
    await requireRole(db, identity.userId, ["admin"]);
    return securityOverview(db);
  },
});

export const PATCH = defineRoute<ResolveSecurityInput, SecurityOverview>({
  schema: resolveSecuritySchema,
  source: "body",
  handler: async ({ db, identity, input }) => {
    await requireRole(db, identity.userId, ["admin"]);
    return resolveSecurityEvents(db, identity.userId, input.id);
  },
});

export const OPTIONS = GET;
