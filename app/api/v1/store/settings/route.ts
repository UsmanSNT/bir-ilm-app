/** Xaridorga ko'rinadigan do'kon shartlari: yetkazish narxi, bepul yetkazish chegarasi, olib ketish, ish vaqti. `?shop=` — do'kon. */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { getPublicSettings } from "@/server/services/store-settings";
import { MAIN_SHOP_ID, type StorePublicSettings } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({ shop: z.string().trim().min(1).max(48).default(MAIN_SHOP_ID) });
type Query = z.infer<typeof querySchema>;

export const GET = defineRoute<Query, StorePublicSettings>({
  schema: querySchema,
  source: "query",
  handler: async ({ db, input }) => getPublicSettings(db, input.shop),
});

export const OPTIONS = GET;
