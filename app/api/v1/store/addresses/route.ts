/** Xaridorning yetkazish manzillari: ro'yxat (GET) va yangi manzil (POST). */
import { defineRoute } from "@/server/http/handler";
import { addAddress, listAddresses } from "@/server/services/store-account";
import { addressSchema, type AddressInput, type StoreAddress } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: StoreAddress[] }>({
  handler: async ({ db, identity }) => ({ items: await listAddresses(db, identity.userId) }),
});

export const POST = defineRoute<AddressInput, { items: StoreAddress[] }>({
  schema: addressSchema,
  source: "body",
  status: 201,
  handler: async ({ db, identity, input }) => ({ items: await addAddress(db, identity.userId, input) }),
});

export const OPTIONS = GET;
