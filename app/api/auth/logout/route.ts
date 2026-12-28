/** Chiqish: login sessiyasini o'chiradi va cookie'ni tozalaydi (keyingi kirishda yangi mehmon bo'ladi). */
import { clearSessionCookie, readToken } from "@/server/auth/identity";
import { deleteSession } from "@/server/auth/sessions";
import { corsContextOf, corsHeaders, isAllowedOrigin, preflightResponse } from "@/server/http/cors";
import { tryGetDb } from "@/server/db/client";

/** Ilova `https://localhost` dan Bearer token bilan chiqadi — brauzer oldin ruxsat (preflight) so'raydi. */
export const OPTIONS = (request: Request) => preflightResponse(corsContextOf(request));

export async function POST(request: Request) {
  const cors = corsContextOf(request);
  if (!isAllowedOrigin(cors)) return Response.json({ ok: false }, { status: 403 });

  const token = readToken(request);
  const db = await tryGetDb();
  if (token && db) await deleteSession(db, token);

  const headers = corsHeaders(cors);
  headers.set("Cache-Control", "no-store");
  headers.append("Set-Cookie", clearSessionCookie(request));
  return Response.json({ ok: true }, { headers });
}
