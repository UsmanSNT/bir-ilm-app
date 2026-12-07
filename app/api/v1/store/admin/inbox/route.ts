/** Xodimlar chat qutisi: umumiy savollar va buyurtma yozishmalari birga, filtrlar bilan (Yangi, To'lov tekshiruvi, Mening, Ochiq, Hal qilingan). */
import { z } from "zod";
import { defineRoute } from "@/server/http/handler";
import { listAdminInbox } from "@/server/services/store-chat";
import { requireStore } from "@/server/services/store-staff";
import { ADMIN_INBOX_FILTERS, type AdminInbox } from "@/shared/contract";

export const runtime = "edge";

const querySchema = z.object({ filter: z.enum(ADMIN_INBOX_FILTERS).default("open") });
type Query = z.infer<typeof querySchema>;

export const GET = defineRoute<Query, AdminInbox>({
  schema: querySchema,
  source: "query",
  handler: async ({ db, identity, input }) => {
    await requireStore(db, identity.userId, "chat");
    return listAdminInbox(db, identity.userId, input.filter);
  },
});

export const OPTIONS = GET;
