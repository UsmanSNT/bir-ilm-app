/** Do'kon xodimlari va rollari (egasi · menejer · operator). Ro'yxat — har bir xodim; rol berish — faqat egasi. */
import { defineRoute } from "@/server/http/handler";
import { listStaff, requireStore, setStaff, shopFrom } from "@/server/services/store-staff";
import { staffSchema, type StaffInput, type StoreStaffMember } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: StoreStaffMember[] }>({
  handler: async ({ request, db, identity }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    return { items: await listStaff(db, shopId) };
  },
});

export const PUT = defineRoute<StaffInput, { items: StoreStaffMember[] }>({
  schema: staffSchema,
  source: "body",
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "staff");
    return { items: await setStaff(db, shopId, identity.userId, input) };
  },
});

export const OPTIONS = GET;
