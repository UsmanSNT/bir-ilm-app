/** Bitta manzil: tahrirlash yoki asosiy qilish (PATCH) va o'chirish (DELETE). */
import { defineRoute } from "@/server/http/handler";
import { badRequest } from "@/server/http/errors";
import { deleteAddress, updateAddress } from "@/server/services/store-account";
import { addressPatchSchema, type AddressPatch, type StoreAddress } from "@/shared/contract";

export const runtime = "edge";

const idOf = (raw: string | undefined) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("Manzil ko‘rsatilmagan.");
  return id;
};

export const PATCH = defineRoute<AddressPatch, { items: StoreAddress[] }>({
  schema: addressPatchSchema,
  source: "body",
  handler: async ({ db, identity, input, params }) => ({ items: await updateAddress(db, identity.userId, idOf(params.id), input) }),
});

export const DELETE = defineRoute<undefined, { items: StoreAddress[] }>({
  handler: async ({ db, identity, params }) => ({ items: await deleteAddress(db, identity.userId, idOf(params.id)) }),
});

export const OPTIONS = PATCH;
