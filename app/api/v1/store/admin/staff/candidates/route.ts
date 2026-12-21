/** Xodim qo'shish uchun foydalanuvchi qidiruvi (ism, tahallus yoki id). Faqat egasi. */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { findStaffCandidates, requireStore, shopFrom } from "@/server/services/store-staff";
import type { StoreStaffCandidate } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({ q: z.string().trim().max(96).default("") });
type Query = z.infer<typeof querySchema>;

export const GET = defineRoute<Query, { items: StoreStaffCandidate[] }>({
  schema: querySchema,
  source: "query",
  handler: async ({ request, db, identity, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "staff");
    return { items: await findStaffCandidates(db, shopId, input.q) };
  },
});

export const OPTIONS = GET;
