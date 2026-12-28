/** Market tepasidagi aylanuvchi joy: faol do'konlar bannerlari va marketning o'z slaydlari. */
import { defineRoute } from "@/server/http/handler";
import { listPublicSlides } from "@/server/services/market-slides";
import type { MarketSlide } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: MarketSlide[] }>({
  handler: async ({ db }) => ({ items: await listPublicSlides(db) }),
});

export const OPTIONS = GET;
