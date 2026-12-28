/** Qo'ng'iroqcha: o'qilmagan shaxsiy bildirishnomalar (reaksiya, izoh, izohga javob) va yangi hafta kitobi. */
import { defineRoute } from "@/server/http/handler";
import { listNotifications } from "@/server/services/notifications";
import { notificationsQuerySchema, type NotificationInbox, type NotificationsQuery } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<NotificationsQuery, NotificationInbox>({
  schema: notificationsQuerySchema,
  source: "query",
  handler: ({ db, identity, input }) => listNotifications(db, identity.userId, input.week === "1", input.appeals === "1"),
});

export const OPTIONS = GET;
