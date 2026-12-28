/** Tashrifni hisoblash: mijoz bo'lim ochilganda yuboradi (mehmon ham, kirgan ham). */
import { clientIp } from "@/server/auth/link-codes";
import { defineRoute } from "@/server/http/handler";
import { limitVisits, recordVisit } from "@/server/services/visits";
import { recordVisitSchema, type RecordVisitInput } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<RecordVisitInput, { recorded: boolean }>({
  schema: recordVisitSchema,
  source: "body",
  handler: async ({ db, identity, input, request, responseHeaders }) => {
    limitVisits(clientIp(request));
    // Mehmon cookie'sini sessiya so'rovi qo'yadi; parallel hisoblash so'rovi uni boshqasiga almashtirmasin.
    if (identity.isNew) responseHeaders.delete("Set-Cookie");
    const recorded = await recordVisit(db, input, {
      userId: identity.userId,
      platform: identity.platform,
      userAgent: request.headers.get("user-agent") ?? "",
      host: (request.headers.get("host") ?? new URL(request.url).host).split(":")[0].toLowerCase(),
    });
    return { recorded };
  },
});

export const OPTIONS = POST;
