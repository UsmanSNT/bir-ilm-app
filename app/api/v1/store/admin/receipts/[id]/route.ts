/** To'lov chekini tasdiqlash yoki rad etish. Tasdiqlansa yangi buyurtma «To'lov tasdiqlandi» holatiga o'tadi. */
import { defineRoute } from "@/server/http/handler";
import { badRequest } from "@/server/http/errors";
import { reviewReceipt } from "@/server/services/store-chat";
import { requireStore, shopFrom } from "@/server/services/store-staff";
import { receiptDecisionSchema, type ReceiptDecision, type StoreMessage, type StoreOrder } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<ReceiptDecision, { message: StoreMessage; order: StoreOrder | null }>({
  schema: receiptDecisionSchema,
  source: "body",
  handler: async ({ request, db, identity, input, params }) => {
    const shopId = shopFrom(request);
    await requireStore(db, shopId, identity.userId, "orders");
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest("Chek ko‘rsatilmagan.");
    return reviewReceipt(db, shopId, identity.userId, id, input);
  },
});

export const OPTIONS = POST;
