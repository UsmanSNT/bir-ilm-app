/** Xodim qo'shish uchun foydalanuvchi qidiruvi (ism, tahallus yoki id). Faqat egasi. */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { findStaffCandidates, requireStore } from "@/server/services/store-staff";
import type { StoreStaffCandidate } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({ q: z.string().trim().max(96).default("") });
type Query = z.infer<typeof querySchema>;

export const GET = defineRoute<Query, { items: StoreStaffCandidate[] }>({
  schema: querySchema,
  source: "query",
  handler: async ({ db, identity, input }) => {
    await requireStore(db, identity.userId, "staff");
    return { items: await findStaffCandidates(db, input.q) };
  },
});

export const OPTIONS = GET;
