/** Xodimni do'kondan chiqarish (faqat egasi). Oxirgi egani chiqarib bo'lmaydi. */
import { defineRoute } from "@/server/http/handler";
import { removeStaff, requireStore } from "@/server/services/store-staff";
import type { StoreStaffMember } from "@/shared/contract";

export const runtime = "edge";

export const DELETE = defineRoute<undefined, { items: StoreStaffMember[] }>({
  handler: async ({ db, identity, params }) => {
    await requireStore(db, identity.userId, "staff");
    return { items: await removeStaff(db, params.userId) };
  },
});

export const OPTIONS = DELETE;
