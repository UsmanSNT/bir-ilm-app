/** Chatdagi rasm: faqat xaridorning o'zi va do'kon xodimlari (chat huquqi bilan) ko'radi. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { resolveIdentity } from "@/server/auth/identity";
import { and, eq } from "drizzle-orm";
import { schema, tryGetDb } from "@/server/db/client";
import { storeRoleOf } from "@/server/services/store-staff";
import { storeCan } from "@/shared/contract";
import { CHAT_FILE_PATTERN, CHAT_USER_PATTERN, chatDir } from "@/server/services/store-chat";

type Segment = { params: Promise<Record<string, string | string[]>> };

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const notFound = () => new Response("Topilmadi", { status: 404 });

export async function GET(request: Request, segment: Segment) {
  const params = await segment.params;
  const uid = String(params.uid);
  const file = String(params.file);
  if (!CHAT_USER_PATTERN.test(uid) || !CHAT_FILE_PATTERN.test(file)) return notFound();

  const db = await tryGetDb();
  if (!db) return notFound();
  const { userId } = await resolveIdentity(request);
  if (userId !== uid) {
    // Xodim — faqat rasm yuborilgan yozishma do'konining chat huquqi bilan.
    const { storeMessages } = schema;
    const message = await db.query.storeMessages.findFirst({
      where: and(eq(storeMessages.userId, uid), eq(storeMessages.imageFile, file)),
      columns: { shopId: true },
    });
    if (!message || !storeCan(await storeRoleOf(db, message.shopId, userId), "chat")) return notFound();
  }

  const bytes = await readFile(path.join(chatDir(uid), file)).catch(() => null);
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": TYPES[file.split(".").pop() ?? ""] ?? "application/octet-stream",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
