/** Do'kon xodimi xaridorga rasm yuboradi (masalan, kitob rasmi yoki hisob raqam): xom tana, Content-Type = image/*. `?order=` — buyurtma yozishmasi. */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { sendImage } from "@/server/services/store-chat";
import type { StoreMessage } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({ order: z.string().trim().min(1).max(64).optional() });
type Query = z.infer<typeof querySchema>;

export const POST = defineRoute<Query, StoreMessage>({
  schema: querySchema,
  source: "query",
  status: 201,
  handler: async ({ request, db, identity, params, input }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "chat");
    const mime = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    return sendImage(db, identity.userId, "admin", params.userId, mime, new Uint8Array(await request.arrayBuffer()), "", input.order ?? null, false, shopId);
  },
});

export const OPTIONS = POST;
