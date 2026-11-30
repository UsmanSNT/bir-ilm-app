/** Donat rekvizitlari: o'qish — hamma (mehmon ham), o'zgartirish — faqat admin. */
import { defineRoute } from "@/server/http/handler";
import { requireRole } from "@/server/services/roles";
import { getDonation, saveDonation } from "@/server/services/site";
import { donationInputSchema, type DonationInput, type DonationSettings } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, DonationSettings>({
  handler: async ({ db }) => getDonation(db),
});

export const PUT = defineRoute<DonationInput, DonationSettings>({
  schema: donationInputSchema,
  source: "body",
  handler: async ({ db, identity, input }) => {
    await requireRole(db, identity.userId, ["admin"], "Donat rekvizitlarini faqat admin o'zgartiradi.");
    return saveDonation(db, input);
  },
});

export const OPTIONS = GET;
