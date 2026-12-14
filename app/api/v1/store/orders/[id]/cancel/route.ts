/** Xaridor o'z buyurtmasini to'lovdan oldin bekor qiladi; tanada ixtiyoriy sabab: `{ reason }`. */
import { defineRoute } from "@/server/http/handler";
import { badRequest, validationFailed } from "@/server/http/errors";
import { cancelOwnOrder } from "@/server/services/store";
import { cancelOrderSchema, type StoreOrder } from "@/shared/contract";

export const runtime = "edge";

/** Tana ixtiyoriy: eski mijozlar bo'sh so'rov yuboradi. */
async function readReason(request: Request): Promise<string> {
  const text = await request.text();
  if (!text.trim()) return "";
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw badRequest("JSON noto'g'ri.");
  }
  const parsed = cancelOrderSchema.safeParse(raw ?? {});
  if (!parsed.success) throw validationFailed({ reason: parsed.error.issues.map((issue) => issue.message) });
  return parsed.data.reason;
}

export const POST = defineRoute<undefined, StoreOrder>({
  handler: async ({ db, identity, params, request }) => cancelOwnOrder(db, identity.userId, params.id, await readReason(request)),
});

export const OPTIONS = POST;
