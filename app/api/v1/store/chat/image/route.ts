/**
 * Xaridor rasm yuboradi: xom tana, Content-Type = image/jpeg|png|webp. `?order=` — buyurtma yozishmasi.
 * `?receipt=1` — to'lov cheki (faqat buyurtma yozishmasida): xodim tasdiqlaguncha «tekshirilmoqda».
 */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { sendImage } from "@/server/services/store-chat";
import type { StoreMessage } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({
  order: z.string().trim().min(1).max(64).optional(),
  receipt: z.enum(["0", "1"]).optional(),
  shop: z.string().trim().min(1).max(48).optional(),
});
type Query = z.infer<typeof querySchema>;

export const POST = defineRoute<Query, StoreMessage>({
  schema: querySchema,
  source: "query",
  status: 201,
  handler: async ({ db, identity, request, input }) => {
    const mime = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    return sendImage(db, identity.userId, "user", identity.userId, mime, new Uint8Array(await request.arrayBuffer()), "", input.order ?? null, input.receipt === "1", input.shop);
  },
});

export const OPTIONS = POST;
