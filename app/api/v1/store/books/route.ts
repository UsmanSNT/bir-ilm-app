/** Kitob bozori vitrinasi: faol do'konlarning narxi qo'yilgan kitoblari, reyting bilan. `?shop=<id>` — bitta do'kon. */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { listStoreBooks } from "@/server/services/store";
import type { StoreBook } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({ shop: z.string().trim().min(1).max(48).optional() });
type Query = z.infer<typeof querySchema>;

export const GET = defineRoute<Query, { items: StoreBook[] }>({
  schema: querySchema,
  source: "query",
  handler: async ({ db, input }) => ({ items: await listStoreBooks(db, input.shop) }),
});

export const OPTIONS = GET;
