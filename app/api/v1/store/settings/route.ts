/** Xaridorga ko'rinadigan do'kon shartlari: yetkazish narxi, bepul yetkazish chegarasi, olib ketish, ish vaqti. */
import { defineRoute } from "@/server/http/handler";
import { getPublicSettings } from "@/server/services/store-settings";
import type { StorePublicSettings } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, StorePublicSettings>({
  handler: async ({ db }) => getPublicSettings(db),
});

export const OPTIONS = GET;
