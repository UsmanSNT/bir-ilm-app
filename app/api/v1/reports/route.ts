/** Izoh, sharh yoki kitobxon ustidan shikoyat (post shikoyati — /api/social). */
import { defineRoute } from "@/server/http/handler";
import { createReport } from "@/server/services/reports";
import { reportSchema, type ReportInput } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<ReportInput, { sent: true }>({
  schema: reportSchema,
  source: "body",
  status: 201,
  handler: ({ db, identity, input }) => createReport(db, identity.userId, input),
});

export const OPTIONS = POST;
