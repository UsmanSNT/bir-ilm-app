/** Xodimni do'kondan chiqarish (faqat egasi). Oxirgi egani chiqarib bo'lmaydi. */
import { defineRoute } from "@/server/http/handler";
import { removeStaff, requireStore, shopFrom } from "@/server/services/store-staff";
import type { StoreStaffMember } from "@/shared/contract";

export const runtime = "edge";

export const DELETE = defineRoute<undefined, { items: StoreStaffMember[] }>({
  handler: async ({ request, db, identity, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "staff");
    return { items: await removeStaff(db, shopId, params.userId) };
  },
});

export const OPTIONS = DELETE;
