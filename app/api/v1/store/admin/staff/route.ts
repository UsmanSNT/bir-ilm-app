/** Do'kon xodimlari va rollari (egasi · menejer · operator). Ro'yxat — har bir xodim; rol berish — faqat egasi. */
import { defineRoute } from "@/server/http/handler";
import { listStaff, requireStore, setStaff } from "@/server/services/store-staff";
import { staffSchema, type StaffInput, type StoreStaffMember } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: StoreStaffMember[] }>({
  handler: async ({ db, identity }) => {
    await requireStore(db, identity.userId, "chat");
    return { items: await listStaff(db) };
  },
});

export const PUT = defineRoute<StaffInput, { items: StoreStaffMember[] }>({
  schema: staffSchema,
  source: "body",
  handler: async ({ db, identity, input }) => {
    await requireStore(db, identity.userId, "staff");
    return { items: await setStaff(db, identity.userId, input) };
  },
});

export const OPTIONS = GET;
