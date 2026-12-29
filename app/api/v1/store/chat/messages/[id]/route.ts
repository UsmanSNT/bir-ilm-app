/** O'z xabarini tahrirlash (PATCH) va o'chirish (DELETE): xaridor ham, do'kon xodimi ham. Muallifni servis tekshiradi. */
import { defineRoute } from "@/server/http/handler";
import { notFound } from "@/server/http/errors";
import { deleteMessage, editMessage } from "@/server/services/store-chat";
import { storeMessageEditSchema, type StoreMessage, type StoreMessageEdit } from "@/shared/contract";

export const runtime = "edge";

function messageId(raw: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw notFound("Xabar topilmadi.");
  return id;
}

export const PATCH = defineRoute<StoreMessageEdit, StoreMessage>({
  schema: storeMessageEditSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => editMessage(db, identity.userId, messageId(params.id), input.body),
});

export const DELETE = defineRoute<undefined, StoreMessage>({
  handler: async ({ db, identity, params }) => deleteMessage(db, identity.userId, messageId(params.id)),
});

export const OPTIONS = PATCH;
